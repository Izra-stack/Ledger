import { Router } from "express";
import multer from "multer";
import Papa from "papaparse";
import readXlsxFile from "read-excel-file/node";
import { z } from "zod";
import { pool, withTransaction } from "../db/pool.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { AppError } from "../middleware/errorHandler.js";
import { logAudit } from "../services/audit.service.js";

export const importsRouter = Router();
importsRouter.use(authenticate, requireRole("staff"));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

const importTypeSchema = z.enum(["Farmer records", "Product records", "Transaction records"]);
type ImportType = z.infer<typeof importTypeSchema>;
type Cell = string | number | boolean | Date | null;

const normalize = (v: string) => v.trim().toLowerCase().replace(/\s+/g, " ");
const phoneKey = (v: string) =>
  v.replace(/[\s()+-]/g, "").replace(/^63(?=9\d{9}$)/, "0");
const headerKey = (v: Cell) =>
  String(v ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const csvHeaders: Record<ImportType, readonly string[]> = {
  "Farmer records": ["name", "contact", "address"],
  "Product records": ["name", "code", "unit", "onhand", "threshold", "unitprice"],
  "Transaction records": ["farmer", "total"],
};

async function parseUploadedFile(file: Express.Multer.File): Promise<Cell[][]> {
  if (/\.xlsx$/i.test(file.originalname)) {
    const rows = await readXlsxFile(file.buffer);
    return rows as Cell[][];
  }
  if (/\.csv$/i.test(file.originalname)) {
    const parsed = Papa.parse<string[]>(file.buffer.toString("utf8"), {
      delimiter: ",",
    });
    if (parsed.errors.length) {
      throw new AppError(
        400,
        "The CSV could not be read. Check that quoted fields are closed.",
      );
    }
    return parsed.data;
  }
  throw new AppError(400, "Choose a CSV or Excel (.xlsx) file.");
}

async function validateSheet(type: ImportType, sheet: Cell[][]) {
  if (sheet.length > 2001) {
    throw new AppError(400, "Import up to 2,000 rows at a time.");
  }

  const headers = sheet[0]?.map(headerKey) ?? [];
  const aliases: Record<string, string> = {
    fullname: "name",
    farmername: type === "Transaction records" ? "farmer" : "name",
    productname: "name",
    contactnumber: "contact",
    phonenumber: "contact",
    productcode: "code",
    lowstockthreshold: "threshold",
    expirydate: "expiry",
    totalamountphp: "total",
    totalamount: "total",
    amount: "total",
    paidamount: "paid",
    transactiondate: "date",
    transactiontype: "type",
    productdescription: "description",
  };
  const columns = headers.map((h) => aliases[h] ?? h);
  if (csvHeaders[type].some((h) => columns.filter((v) => v === h).length !== 1)) {
    throw new AppError(400, "The first row must contain each required column once.");
  }

  const source = sheet
    .slice(1)
    .map((cells, index) => ({ cells, number: index + 2 }))
    .filter(({ cells }) => cells.some((c) => String(c ?? "").trim()));

  if (!source.length) {
    throw new AppError(400, "The file contains no records.");
  }

  const cell = (cells: Cell[], field: string) => cells[columns.indexOf(field)];
  const field = (cells: Cell[], name: string) =>
    String(cell(cells, name) ?? "").trim();

  if (type === "Farmer records") {
    const existing = await pool.query<{
      normalized_name: string;
      normalized_contact: string;
    }>(
      `SELECT normalized_name, normalized_contact FROM farmers WHERE deleted_at IS NULL`,
    );
    const names = new Set(existing.rows.map((r) => r.normalized_name));
    const contacts = new Set(existing.rows.map((r) => r.normalized_contact));

    const rows = source.map(({ cells, number }) => {
      const name = field(cells, "name");
      const rawContact = field(cells, "contact");
      const normPhone = phoneKey(rawContact);
      const contact = /^9\d{9}$/.test(normPhone) ? `0${normPhone}` : rawContact;
      const address = field(cells, "address");
      const base = { number, name: name || "Unnamed item" };

      if (!name) return { ...base, issue: "Missing name" };
      if (!/^\d{7,15}$/.test(phoneKey(contact)) || !address) {
        return { ...base, issue: "Valid contact and address required" };
      }
      if (names.has(normalize(name)) || contacts.has(phoneKey(contact))) {
        return { ...base, issue: "Possible duplicate" };
      }
      names.add(normalize(name));
      contacts.add(phoneKey(contact));
      return { ...base, record: { name, contact, address } };
    });

    return { type, rows };
  }

  if (type === "Transaction records") {
    const [existingFarmers, existingSales, existingCash] = await Promise.all([
      pool.query<{ id: string; normalized_name: string }>(
        `SELECT id, normalized_name FROM farmers WHERE deleted_at IS NULL`,
      ),
      pool.query<{ farmer_id: string; sale_date: string; total_cents: string }>(
        `SELECT farmer_id, sale_date::text AS sale_date, total_cents::text AS total_cents FROM sales WHERE deleted_at IS NULL`,
      ),
      pool.query<{ farmer_id: string; release_date: string; amount_cents: string }>(
        `SELECT farmer_id, released_at::date::text AS release_date, amount_cents::text AS amount_cents FROM cash_assistance WHERE deleted_at IS NULL`,
      ),
    ]);
    const farmerMap = new Map(existingFarmers.rows.map((r) => [r.normalized_name, r.id]));
    const seenKeys = new Set<string>([
      ...existingSales.rows.map((r) => `sale:${r.farmer_id}:${r.sale_date}:${r.total_cents}`),
      ...existingCash.rows.map((r) => `cash_assistance:${r.farmer_id}:${r.release_date}:${r.amount_cents}`),
    ]);

    const parseTransactionDate = (rawCell: Cell, rawText: string): string => {
      if (rawCell instanceof Date) return rawCell.toISOString().slice(0, 10);
      if (typeof rawCell === "number" && Number.isFinite(rawCell) && rawCell > 20000) {
        return new Date(Math.round((rawCell - 25569) * 86400 * 1000)).toISOString().slice(0, 10);
      }
      if (/^\d{5}$/.test(rawText)) {
        return new Date(Math.round((Number(rawText) - 25569) * 86400 * 1000)).toISOString().slice(0, 10);
      }
      return rawText;
    };

    const rows = source.map(({ cells, number }) => {
      const farmer = field(cells, "farmer");
      const totalStr = field(cells, "total").replace(/,/g, "");
      const paidStr = (columns.includes("paid") ? field(cells, "paid") : "").replace(/,/g, "") || "0";
      const total = Number(totalStr);
      const paid = Number(paidStr);
      const dateCell = columns.includes("date") ? cell(cells, "date") : null;
      const dateRaw = columns.includes("date") ? field(cells, "date") : "";
      const date = parseTransactionDate(dateCell, dateRaw);
      const dateTime = Date.parse(date);
      const txType = columns.includes("type") ? field(cells, "type") : "";
      const txDesc = columns.includes("description") ? field(cells, "description") : "";
      const hint = `${txType} ${txDesc}`.toLowerCase();
      const category = /\b(cash|assistance|loan|borrow|borrowed)\b/.test(hint) ? "cash_assistance" : "sale";
      const base = { number, name: farmer || "Unnamed transaction" };

      if (!farmer) return { ...base, issue: "Missing farmer" };
      const farmerId = farmerMap.get(normalize(farmer));
      if (!farmerId) return { ...base, issue: "Farmer not found" };
      if (
        !/^\d+(\.\d{1,2})?$/.test(totalStr) ||
        !/^\d+(\.\d{1,2})?$/.test(paidStr) ||
        !Number.isSafeInteger(Math.round(total * 100)) ||
        !Number.isSafeInteger(Math.round(paid * 100)) ||
        total <= 0 ||
        paid > total
      ) {
        return { ...base, issue: "Invalid total or paid amount" };
      }
      if (
        date &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          !Number.isFinite(dateTime) ||
          new Date(dateTime).toISOString().slice(0, 10) !== date)
      ) {
        return { ...base, issue: "Invalid date" };
      }

      const totalCents = Math.round(total * 100);
      const paidCents = Math.round(paid * 100);
      const saleDate = date || new Date().toISOString().slice(0, 10);
      const dedupeKey = `${category}:${farmerId}:${saleDate}:${totalCents}`;
      if (seenKeys.has(dedupeKey)) {
        return { ...base, issue: "Duplicate transaction" };
      }
      seenKeys.add(dedupeKey);

      const status = paidCents >= totalCents ? "paid" : paidCents > 0 ? "partial" : "credit";
      return {
        ...base,
        record: {
          category,
          farmerId,
          totalCents,
          paidCents,
          status,
          saleDate,
        },
      };
    });

    return { type, rows };
  }

  const existing = await pool.query<{ name: string; code: string }>(
    `SELECT LOWER(name) AS name, LOWER(code) AS code FROM products WHERE deleted_at IS NULL`,
  );
  const names = new Set(existing.rows.map((r) => normalize(r.name)));
  const codes = new Set(existing.rows.map((r) => normalize(r.code)));

  const rows = source.map(({ cells, number }) => {
    const name = field(cells, "name");
    const code = field(cells, "code");
    const unit = field(cells, "unit");
    const quantity = field(cells, "onhand");
    const minimum = field(cells, "threshold");
    const price = field(cells, "unitprice");
    const onHand = Number(quantity);
    const threshold = Number(minimum);
    const unitPrice = Number(price);
    const expiryCell = cell(cells, "expiry");
    const expiry =
      expiryCell instanceof Date
        ? expiryCell.toISOString().slice(0, 10)
        : field(cells, "expiry");
    const expiryTime = Date.parse(expiry);
    const base = { number, name: name || "Unnamed item" };

    if (!name) return { ...base, issue: "Missing name" };
    if (!code || !unit) return { ...base, issue: "Missing code or unit" };
    if (
      ![quantity, minimum].every((v) => /^\d+$/.test(v)) ||
      ![onHand, threshold].every((value) => Number.isSafeInteger(value) && value <= 2_147_483_647) ||
      !/^\d+(\.\d{1,2})?$/.test(price) ||
      !Number.isSafeInteger(Math.round(unitPrice * 100))
    ) {
      return { ...base, issue: "Invalid stock, threshold, or unit price" };
    }
    if (
      expiry &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(expiry) ||
        !Number.isFinite(expiryTime) ||
        new Date(expiryTime).toISOString().slice(0, 10) !== expiry)
    ) {
      return { ...base, issue: "Invalid expiry date" };
    }
    if (names.has(normalize(name)) || codes.has(normalize(code))) {
      return { ...base, issue: "Possible duplicate" };
    }
    names.add(normalize(name));
    codes.add(normalize(code));
    return {
      ...base,
      record: {
        code,
        name,
        unit,
        onHand,
        threshold,
        unitPriceCents: Math.round(unitPrice * 100),
        expiry: expiry || null,
      },
    };
  });

  return { type, rows };
}

importsRouter.get("/", async (_req, res, next) => {
  try {
    const result = await pool.query<{
      id: string;
      date: string;
      file_name: string;
      imported_count: number;
    }>(
      `SELECT id, TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
              file_name, imported_count
       FROM import_batches
       ORDER BY created_at DESC
       LIMIT 100`,
    );
    res.json({
      history: result.rows.map((r) => ({
        id: r.id,
        date: r.date,
        file: r.file_name,
        imported: r.imported_count,
      })),
    });
  } catch (err) {
    next(err);
  }
});

importsRouter.post("/validate", upload.single("file"), async (req, res, next) => {
  try {
    if (!req.file) throw new AppError(400, "No file uploaded.");
    const type = importTypeSchema.parse(req.body.type);
    const sheet = await parseUploadedFile(req.file);
    const batch = await validateSheet(type, sheet);
    res.json({ batch });
  } catch (err) {
    next(err);
  }
});

importsRouter.post("/commit", upload.single("file"), async (req, res, next) => {
  try {
    if (!req.file) throw new AppError(400, "No file uploaded.");
    const type = importTypeSchema.parse(req.body.type);
    const sheet = await parseUploadedFile(req.file);
    const batch = await validateSheet(type, sheet);
    const validRows = batch.rows.filter((r) => "record" in r && r.record);

    if (!validRows.length) {
      throw new AppError(400, "There are no valid rows to import.");
    }

    const result = await withTransaction(async (client) => {
      const skipped = batch.rows.length - validRows.length;
      const batchRes = await client.query<{ id: string }>(
        `INSERT INTO import_batches (import_type, file_name, imported_count, skipped_count, created_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [batch.type, req.file!.originalname, validRows.length, skipped, req.user!.id],
      );

      if (batch.type === "Farmer records") {
        for (const row of validRows) {
          const rec = (row as { record: { name: string; contact: string; address: string } }).record;
          await client.query(
            `INSERT INTO farmers (name, normalized_name, contact, normalized_contact, address, created_by)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              rec.name,
              normalize(rec.name),
              rec.contact,
              phoneKey(rec.contact),
              rec.address,
              req.user!.id,
            ],
          );
        }
      } else if (batch.type === "Product records") {
        for (const row of validRows) {
          const rec = (row as {
            record: {
              code: string;
              name: string;
              unit: string;
              onHand: number;
              threshold: number;
              unitPriceCents: number;
              expiry: string | null;
            };
          }).record;
          const productResult = await client.query<{ id: string }>(
            `INSERT INTO products (code, name, unit, unit_price_cents, on_hand, threshold, expiry_date)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING id`,
            [
              rec.code,
              rec.name,
              rec.unit,
              rec.unitPriceCents,
              rec.onHand,
              rec.threshold,
              rec.expiry,
            ],
          );
          if (rec.onHand > 0) {
            await client.query(
              `INSERT INTO stock_movements (product_id, kind, change_qty, balance_after, reason, reference_type, reference_id, created_by)
               VALUES ($1, 'stock_in', $2, $2, $3, 'import_batch', $4, $5)`,
              [
                productResult.rows[0].id,
                rec.onHand,
                `Opening stock from ${req.file!.originalname}`,
                batchRes.rows[0].id,
                req.user!.id,
              ],
            );
          }
        }
      } else {
        for (const row of validRows) {
          const rec = (row as {
            record: {
              category: "cash_assistance" | "sale";
              farmerId: string;
              totalCents: number;
              paidCents: number;
              status: string;
              saleDate: string;
            };
          }).record;
          if (rec.category === "cash_assistance") {
            const outstandingCents = Math.max(0, rec.totalCents - rec.paidCents);
            await client.query(
              `INSERT INTO cash_assistance (farmer_id, amount_cents, principal_outstanding_cents, released_at, created_by)
               VALUES ($1, $2, $3, $4::date, $5)`,
              [
                rec.farmerId,
                rec.totalCents,
                outstandingCents,
                rec.saleDate,
                req.user!.id,
              ],
            );
          } else {
            await client.query(
              `INSERT INTO sales (farmer_id, total_cents, paid_cents, status, sale_date, created_by)
               VALUES ($1, $2, $3, $4, $5, $6)`,
              [
                rec.farmerId,
                rec.totalCents,
                rec.paidCents,
                rec.status,
                rec.saleDate,
                req.user!.id,
              ],
            );
          }
        }
      }

      await logAudit(client, {
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: `Imported ${batch.type.toLowerCase()}`,
        entityType: "import",
        entityId: batchRes.rows[0].id,
        entityLabel: req.file!.originalname,
        metadata: { imported: validRows.length, skipped },
      });

      return { imported: validRows.length, skipped };
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

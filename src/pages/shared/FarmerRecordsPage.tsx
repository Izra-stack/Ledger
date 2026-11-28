import {
  loadRecordedPayments,
  loadTransactions,
} from "../../data/transactions";
import { loadSaleReceipts } from "../../data/inventory";
import { useEffect, useRef, useState } from "react";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import RegisterFarmerDialog from "../../components/farmers/RegisterFarmerDialog";
import {
  loadRegistrations,
  registrationKey,
  sampleFarmers,
  type Farmer,
  type Registration,
} from "../../data/farmers";
import { pesos } from "../../data/ownerDashboard";
import addIcon from "../../assets/icons/add.svg";
import SearchField from "../../components/ui/SearchField";
import "../../styles/OwnerFarmerRecords.css";

function Profile({ farmer, onEdit }: { farmer: Farmer; onEdit: () => void }) {
  return (
    <>
      <div className="farmer-profile-heading">
        <h2 id="profile-heading">Farmer profile</h2>
        <button type="button" onClick={onEdit}>
          Edit profile
        </button>
      </div>
      <h3>{farmer.name}</h3>
      <p className="farmer-phone">{farmer.contact}</p>
      <h4>Address</h4>
      <p>{farmer.address || "No address recorded."}</p>
      <div className="farmer-balance">
        Outstanding balance<strong>{pesos(farmer.outstanding)}</strong>
      </div>
      <section className="farmer-history">
        <h3>Transaction history</h3>
        {farmer.history.length ? (
          <ul>
            {farmer.history.map((entry) => (
              <li key={entry.label}>
                <span>
                  {entry.label}
                  <small>{entry.date}</small>
                </span>
                <strong>
                  {entry.amount < 0 ? "−" : ""}
                  {pesos(Math.abs(entry.amount))}
                </strong>
              </li>
            ))}
          </ul>
        ) : (
          <p>No transactions recorded.</p>
        )}
      </section>
    </>
  );
}

export default function FarmerRecordsPage({
  role,
}: {
  role: "owner" | "staff";
}) {
  const [registered, setRegistered] = useState(loadRegistrations);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(sampleFarmers[0].id);
  const [dialog, setDialog] = useState<"register" | Farmer | null>(null);
  const profile = useRef<HTMLElement>(null);
  const sampleIds = new Set(sampleFarmers.map((farmer) => farmer.id));
  const savedRecords = new Map(registered.map((farmer) => [farmer.id, farmer]));
  const [sales] = useState(loadSaleReceipts);
  const [payments] = useState(() => {
    const farmerBySale = new Map(
      loadTransactions().map((sale) => [sale.reference, sale.farmerId]),
    );
    return loadRecordedPayments().map((payment) => ({
      ...payment,
      farmerId: farmerBySale.get(payment.reference),
    }));
  });
  const farmers: Farmer[] = [
    ...registered
      .filter((farmer) => !sampleIds.has(farmer.id))
      .map((farmer) => ({ ...farmer, outstanding: 0, history: [] })),
    ...sampleFarmers.map((farmer) => ({
      ...farmer,
      ...savedRecords.get(farmer.id),
    })),
  ].map((farmer) => {
    const receipts = sales.filter((receipt) => receipt.farmerId === farmer.id);
    const followUps = payments.filter(
      (payment) => payment.farmerId === farmer.id,
    );
    return {
      ...farmer,
      outstanding:
        (Math.round(farmer.outstanding * 100) +
          receipts.reduce(
            (total, receipt) => total + receipt.total - receipt.paid,
            0,
          ) -
          followUps.reduce((total, payment) => total + payment.cents, 0)) /
        100,
      history: [
        ...followUps.map((payment) => ({
          label: `Payment #${payment.id}`,
          date: payment.date,
          amount: -payment.cents / 100,
        })),
        ...receipts.flatMap((receipt) => [
          {
            label: `Sale #${receipt.reference}`,
            date: receipt.date,
            amount: receipt.total / 100,
          },
          ...(receipt.paid
            ? [
                {
                  label: `Payment for sale #${receipt.reference}`,
                  date: receipt.date,
                  amount: -receipt.paid / 100,
                },
              ]
            : []),
        ]),
        ...farmer.history,
      ],
    };
  });
  const term = query.trim().toLowerCase();
  const normalizePhone = (value: string) =>
    value.toLowerCase().replace(/[\s()+-]/g, "");
  const phoneTerm = normalizePhone(term);
  const results = farmers.filter(
    (f) =>
      f.name.toLowerCase().includes(term) ||
      (phoneTerm.length > 0 && normalizePhone(f.contact).includes(phoneTerm)),
  );
  const selected = results.find((f) => f.id === selectedId) ?? results[0];

  useEffect(() => {
    try {
      sessionStorage.setItem(registrationKey, JSON.stringify(registered));
    } catch {
      /* Keep the preview usable in memory. */
    }
  }, [registered]);

  function saveFarmer(fields: Registration, id: string = crypto.randomUUID()) {
    const farmer = { id, ...fields };
    setRegistered((rows) => [farmer, ...rows.filter((row) => row.id !== id)]);
    showFarmer(id);
  }

  function showFarmer(id: string) {
    setQuery("");
    setSelectedId(id);
    setDialog(null);
  }

  function selectFarmer(id: string) {
    setSelectedId(id);
    if (window.matchMedia("(max-width: 1050px)").matches)
      profile.current?.focus();
  }

  return (
    <div className="owner-dashboard">
      <OwnerSidebar role={role} activePage="farmers" />
      <main className="owner-main farmers-main">
        <header className="owner-heading farmers-heading">
          <h1>Farmer Records</h1>
          <button
            className="register-trigger"
            onClick={() => setDialog("register")}
          >
            <img src={addIcon} alt="" />
            Register farmer
          </button>
        </header>
        <div className="farmer-columns">
          <section
            className="farmer-directory"
            aria-labelledby="directory-heading"
          >
            <h2 id="directory-heading">Farmer directory</h2>
            <SearchField
              className="farmer-search"
              placeholder="Search by name or contact number"
              value={query}
              onChange={setQuery}
            />
            <div className="farmer-table-wrap">
              <table className="farmer-table">
                <thead>
                  <tr>
                    <th>Farmer</th>
                    <th>Contact</th>
                    <th>Outstanding</th>
                    <th aria-label="Profile" />
                  </tr>
                </thead>
                <tbody>
                  {results.map((farmer) => (
                    <tr key={farmer.id} onClick={() => selectFarmer(farmer.id)}>
                      <th scope="row">{farmer.name}</th>
                      <td>{farmer.contact}</td>
                      <td>₱{farmer.outstanding}</td>
                      <td>
                        <button
                          aria-label={`View profile for ${farmer.name}`}
                          aria-controls="selected-farmer"
                          aria-pressed={selected?.id === farmer.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            selectFarmer(farmer.id);
                          }}
                        >
                          <span aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!results.length && (
              <p className="farmer-empty">No farmers match your search.</p>
            )}
            <p role="status" className="farmer-count">
              {results.length} farmer{" "}
              {results.length === 1 ? "record" : "records"}
            </p>
          </section>
          <aside
            id="selected-farmer"
            className="farmer-profile"
            aria-labelledby="profile-heading"
            ref={profile}
            tabIndex={-1}
          >
            {selected ? (
              <Profile farmer={selected} onEdit={() => setDialog(selected)} />
            ) : (
              <>
                <h2 id="profile-heading">Farmer profile</h2>
                <p>No farmer selected.</p>
              </>
            )}
          </aside>
        </div>
        {dialog && (
          <RegisterFarmerDialog
            farmer={dialog === "register" ? undefined : dialog}
            farmers={farmers}
            onClose={() => setDialog(null)}
            onSave={saveFarmer}
            onUseExisting={showFarmer}
          />
        )}
      </main>
    </div>
  );
}

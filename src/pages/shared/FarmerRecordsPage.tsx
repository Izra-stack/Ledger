import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../api/client";
import OwnerSidebar from "../../components/layout/OwnerSidebar";
import RegisterFarmerDialog from "../../components/farmers/RegisterFarmerDialog";
import type { Farmer, Registration } from "../../data/farmers";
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
            {farmer.history.map((entry, idx) => (
              <li key={`${entry.label}-${idx}`}>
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
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [dialog, setDialog] = useState<"register" | Farmer | null>(null);
  const profile = useRef<HTMLElement>(null);

  async function reloadFarmers(focusId?: string) {
    setIsLoading(true);
    setLoadError(false);
    try {
      const res = await apiFetch<{ farmers: Farmer[] }>("/api/farmers");
      setFarmers(res.farmers);
      if (focusId) setSelectedId(focusId);
      else if (res.farmers[0] && !selectedId) setSelectedId(res.farmers[0].id);
    } catch {
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void reloadFarmers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  async function saveFarmer(fields: Registration, id?: string) {
    if (id) {
      await apiFetch<{ farmer: Farmer }>(`/api/farmers/${id}`, {
        method: "PATCH",
        body: JSON.stringify(fields),
      });
      setQuery("");
      setDialog(null);
      await reloadFarmers(id);
    } else {
      const res = await apiFetch<{ farmer: Farmer }>("/api/farmers", {
        method: "POST",
        body: JSON.stringify(fields),
      });
      setQuery("");
      setDialog(null);
      await reloadFarmers(res.farmer.id);
    }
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
            type="button"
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
                  {!isLoading && !loadError && results.map((farmer) => (
                    <tr key={farmer.id} onClick={() => selectFarmer(farmer.id)}>
                      <th scope="row">{farmer.name}</th>
                      <td>{farmer.contact}</td>
                      <td>₱{farmer.outstanding}</td>
                      <td>
                        <button
                          type="button"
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
            {loadError && !isLoading && (
              <p className="farmer-empty" role="alert">
                Couldn’t load farmer records.{" "}
                <button type="button" onClick={() => void reloadFarmers()}>
                  Try again
                </button>
              </p>
            )}
            {!isLoading && !loadError && !results.length && (
              <p className="farmer-empty">
                {farmers.length === 0
                  ? "No farmers found."
                  : "No farmers match your search."}
              </p>
            )}
            {!isLoading && (
              <p role="status" className="farmer-count">
                {`${results.length} farmer ${results.length === 1 ? "record" : "records"}`}
              </p>
            )}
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

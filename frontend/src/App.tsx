import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { parseRangeResult, suburbiaApi } from "./api";
import Spectrum, { type Directory } from "./Spectrum";

const STATES = [
  { code: "NSW", name: "New South Wales" },
  { code: "VIC", name: "Victoria" },
  { code: "WA", name: "Western Australia" },
  { code: "QLD", name: "Queensland" },
  { code: "SA", name: "South Australia" },
  { code: "TAS", name: "Tasmania" },
  { code: "ACT", name: "Australian Capital Territory" },
  { code: "NT", name: "Northern Territory" },
];

const TABS = [
  { id: "state", label: "States", title: "Explore suburbs" },
  { id: "range", label: "Range", title: "Search postcode range" },
  { id: "add", label: "Add", title: "Add suburbs" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const message = (error: unknown, fallback: string) =>
  error instanceof TypeError
    ? "Can't reach the server. Check your connection and try again."
    : error instanceof Error
      ? error.message
      : fallback;
const digits = (value: string) => value.replace(/\D/g, "");
const four = (code: number) => String(code).padStart(4, "0");

/** Hyprland-style focus: the tile under the pointer or keyboard wears the gradient border. */
function focusTile(event: Event) {
  const tile = event.target instanceof Element && event.target.closest(".tile");
  if (!tile) return;
  document.querySelectorAll(".tile.on").forEach((other) => other.classList.remove("on"));
  tile.classList.add("on");
}

function App() {
  const [tab, setTab] = useState<Tab>("state");
  const [state, setState] = useState("NSW");
  const [directory, setDirectory] = useState<Directory>({});
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("2000");
  const [to, setTo] = useState("2010");
  const [result, setResult] = useState<{
    from: string;
    to: string;
    suburbs: string[];
    totalCharacters: number;
  } | null>(null);
  const [postcode, setPostcode] = useState("");
  const [suburbNames, setSuburbNames] = useState("");
  const [writeKey, setWriteKey] = useState(() => sessionStorage.getItem("suburbiaWriteKey") ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadStates = useCallback((codes: string[]) => {
    setFailed((current) =>
      Object.fromEntries(Object.entries(current).filter(([code]) => !codes.includes(code))),
    );
    for (const code of codes) {
      suburbiaApi
        .byState(code)
        .then((records) => setDirectory((current) => ({ ...current, [code]: records })))
        .catch((err: unknown) =>
          setFailed((current) => ({
            ...current,
            [code]: message(err, "This state could not be loaded."),
          })),
        );
    }
  }, []);

  useEffect(() => loadStates(STATES.map((item) => item.code)), [loadStates]);

  useEffect(() => {
    document.addEventListener("pointerover", focusTile);
    document.addEventListener("focusin", focusTile);
    return () => {
      document.removeEventListener("pointerover", focusTile);
      document.removeEventListener("focusin", focusTile);
    };
  }, []);

  function changeTab(next: Tab) {
    setTab(next);
    setError("");
    setNotice("");
  }

  const records = directory[state];
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!records || !query) return records ?? [];
    return records.filter(
      (record) =>
        record.postcode.includes(query) ||
        record.name.some((name) => name.toLowerCase().includes(query)),
    );
  }, [records, search]);

  const totals = useMemo(() => {
    const all = Object.values(directory).flat();
    return {
      postcodes: new Set(all.map((record) => record.postcode)).size,
      suburbs: all.reduce((sum, record) => sum + record.name.length, 0),
    };
  }, [directory]);
  const largest = Math.max(1, ...Object.values(directory).map((list) => list.length));

  const range = useMemo<[number, number]>(() => {
    const ready = from.length === 4 && to.length === 4;
    return ready ? [Number(from), Number(to)] : [0, -1];
  }, [from, to]);

  const existing = useMemo(
    () =>
      postcode.length === 4
        ? Object.values(directory)
            .flat()
            .find((record) => record.postcode === postcode)
        : undefined,
    [directory, postcode],
  );
  const point = useMemo<[number, number]>(
    () => (postcode.length === 4 ? [Number(postcode), Number(postcode)] : [0, -1]),
    [postcode],
  );

  async function submitRange(event: FormEvent) {
    event.preventDefault();
    if (from.length !== 4 || to.length !== 4) {
      setError("Enter both postcodes as four digits.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      setResult({ from, to, ...parseRangeResult(await suburbiaApi.byPostcodeRange(from, to)) });
    } catch (err) {
      setError(message(err, "Unable to search this range."));
    } finally {
      setBusy(false);
    }
  }

  async function submitRecords(event: FormEvent) {
    event.preventDefault();
    const names = suburbNames
      .split(/[\n,;]/)
      .map((name) => name.trim())
      .filter(Boolean);
    if (postcode.length !== 4 || names.length === 0) {
      setError("Enter a four-digit postcode and at least one suburb name.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      sessionStorage.setItem("suburbiaWriteKey", writeKey);
      const saved = await suburbiaApi.save([{ postcode, name: names }], writeKey);
      setNotice(`Saved ${postcode}. The directory now holds ${saved.length} postcodes.`);
      setPostcode("");
      setSuburbNames("");
      loadStates(STATES.map((item) => item.code));
    } catch (err) {
      setError(message(err, "Unable to save the record."));
    } finally {
      setBusy(false);
    }
  }

  const alerts = (
    <>
      {error && (
        <div className="alert error" role="alert">
          <span>{error}</span>
          <button className="btn" onClick={() => setError("")}>
            Dismiss
          </button>
        </div>
      )}
      {notice && (
        <div className="alert" role="status">
          <span>{notice}</span>
          <button className="btn" onClick={() => setNotice("")}>
            Dismiss
          </button>
        </div>
      )}
    </>
  );

  return (
    <>
      <header className="tile bar">
        <span className="name">Suburbia</span>
        <nav aria-label="Main navigation">
          {TABS.map((item) => (
            <button
              key={item.id}
              className="workspace"
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => changeTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main>
        <section className="tile stage">
          <div className="plate">
            <h1>{TABS.find((item) => item.id === tab)!.title}</h1>
            <dl className="facts">
              <div>
                <dt>Postcodes</dt>
                <dd>{totals.postcodes.toLocaleString("en")}</dd>
              </div>
              <div>
                <dt>Suburb names</dt>
                <dd>{totals.suburbs.toLocaleString("en")}</dd>
              </div>
            </dl>
          </div>
          {tab === "state" && (
            <Spectrum
              directory={directory}
              selected={state}
              onPick={(code) => {
                setState(code);
                setSearch("");
              }}
            />
          )}
          {tab === "range" && (
            <Spectrum
              directory={directory}
              range={range}
              onRange={(low, high) => {
                setFrom(four(low));
                setTo(four(high));
              }}
            />
          )}
          {tab === "add" && <Spectrum directory={directory} range={point} />}
        </section>

        {tab === "state" && (
          <div className="columns">
            <section className="tile pad">
              <h2>States and territories</h2>
              {STATES.map((item) => {
                const list = directory[item.code];
                return (
                  <button
                    key={item.code}
                    className="state"
                    aria-pressed={state === item.code}
                    onClick={() => {
                      setState(item.code);
                      setSearch("");
                    }}
                  >
                    <strong>{item.code}</strong>
                    <span className="state-name">{item.name}</span>
                    <span
                      className="ticks"
                      style={{
                        backgroundSize: `${((list?.length ?? 0) / largest) * 100}% 100%, 100% 100%`,
                      }}
                    />
                    <span className="num">
                      {list ? list.length : failed[item.code] ? "Failed" : "…"}
                    </span>
                  </button>
                );
              })}
            </section>

            <section className="tile pad">
              <div className="heading">
                <h2>{STATES.find((item) => item.code === state)?.name}</h2>
                <span className="muted num">
                  {filtered.length} {filtered.length === 1 ? "postcode" : "postcodes"}
                </span>
              </div>
              <input
                type="search"
                aria-label="Filter by suburb or postcode"
                placeholder="Filter by suburb or postcode"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {failed[state] && !records ? (
                <div className="alert error" role="alert">
                  <span>{failed[state]}</span>
                  <button className="btn" onClick={() => loadStates([state])}>
                    Try again
                  </button>
                </div>
              ) : !records ? (
                <p className="muted">Loading postcodes…</p>
              ) : filtered.length === 0 ? (
                <p className="muted">
                  Nothing in {state} matches “{search.trim()}”.
                </p>
              ) : (
                <div className="scroller" tabIndex={0} role="region" aria-label="Postcodes">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Postcode</th>
                        <th scope="col">Suburbs</th>
                        <th scope="col" className="num">
                          Count
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((record) => (
                        <tr key={record.postcode}>
                          <td className="code">{record.postcode}</td>
                          <td>{record.name.join(", ")}</td>
                          <td className="num muted">{record.name.length}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "range" && (
          <div className="columns">
            <section className="tile pad">
              <h2>Range</h2>
              {alerts}
              <form onSubmit={submitRange}>
                <div className="pair">
                  <label>
                    From
                    <input
                      className="big"
                      inputMode="numeric"
                      maxLength={4}
                      value={from}
                      onChange={(event) => setFrom(digits(event.target.value))}
                      placeholder="2000"
                    />
                  </label>
                  <label>
                    To
                    <input
                      className="big"
                      inputMode="numeric"
                      maxLength={4}
                      value={to}
                      onChange={(event) => setTo(digits(event.target.value))}
                      placeholder="2010"
                    />
                  </label>
                </div>
                <button className="btn main" disabled={busy} type="submit">
                  {busy ? "Searching…" : "Search range"}
                </button>
              </form>
            </section>
            <section className="tile pad">
              <h2>Matching suburbs</h2>
              {!result ? (
                <p className="muted">
                  Drag across the bars above or type two postcodes, then search.
                </p>
              ) : (
                <>
                  <dl className="facts wide">
                    <div>
                      <dt>Range</dt>
                      <dd>
                        {result.from} to {result.to}
                      </dd>
                    </div>
                    <div>
                      <dt>Suburbs</dt>
                      <dd>{result.suburbs.length.toLocaleString("en")}</dd>
                    </div>
                    <div>
                      <dt>Characters in names</dt>
                      <dd>{result.totalCharacters.toLocaleString("en")}</dd>
                    </div>
                  </dl>
                  {result.suburbs.length ? (
                    <ul className="names scroller" tabIndex={0}>
                      {result.suburbs.map((name, index) => (
                        <li key={name + index}>{name}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted">No suburbs in this range. Try a wider one.</p>
                  )}
                </>
              )}
            </section>
          </div>
        )}

        {tab === "add" && (
          <div className="columns">
            <section className="tile pad">
              <h2>New record</h2>
              {alerts}
              <form onSubmit={submitRecords}>
                <label>
                  Postcode
                  <input
                    className="big"
                    inputMode="numeric"
                    maxLength={4}
                    value={postcode}
                    onChange={(event) => setPostcode(digits(event.target.value))}
                    placeholder="2000"
                  />
                </label>
                <label>
                  Suburb names, one per line
                  <textarea
                    rows={5}
                    value={suburbNames}
                    onChange={(event) => setSuburbNames(event.target.value)}
                    placeholder={"Sydney\nBarangaroo\nDawes Point"}
                  />
                </label>
                <label>
                  Write key
                  <input
                    type="password"
                    autoComplete="off"
                    value={writeKey}
                    onChange={(event) => setWriteKey(event.target.value.trim())}
                    placeholder="Only if this server requires one"
                  />
                </label>
                <button className="btn main" disabled={busy} type="submit">
                  {busy ? "Saving…" : "Save suburbs"}
                </button>
              </form>
            </section>
            <section className="tile pad">
              <h2>Already at this postcode</h2>
              {existing ? (
                <>
                  <p className="note">Saving replaces these names for {postcode}.</p>
                  <ul className="names">
                    {existing.name.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="muted">
                  {postcode.length === 4
                    ? `No state lists ${postcode} yet.`
                    : "Enter a postcode to see which suburbs it already has."}
                </p>
              )}
            </section>
          </div>
        )}
      </main>
    </>
  );
}

export default App;

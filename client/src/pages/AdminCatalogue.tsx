import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "wouter";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { ArrowLeft, LoaderCircle, Plus, Save, X } from "lucide-react";
import type { AppRouter } from "../../../server/routers";
import { trpc } from "@/lib/trpc";

type Catalogue = inferRouterOutputs<AppRouter>["catalogue"]["adminList"];
type Venue = Catalogue["venues"][number];
type Artist = Catalogue["artists"][number];
type AvailabilityRequest = inferRouterOutputs<AppRouter>["marketplace"]["adminListAvailabilityRequests"][number];
type VenueInput = inferRouterInputs<AppRouter>["catalogue"]["createVenue"];
type ArtistInput = inferRouterInputs<AppRouter>["catalogue"]["createArtist"];

type VenueDraft = {
  id: string; name: string; city: string; area: string; type: string; capacity: string;
  description: string; imageUrl: string; amenities: string; rules: string; minimumHours: string;
  priceRupees: string; availabilityMode: "instant" | "partner" | "manual";
};
type ArtistDraft = {
  id: string; name: string; city: string; genre: string; lineup: string; description: string;
  imageUrl: string; role: string; languages: string; performanceDurationMinutes: string;
  technicalNeeds: string; travelRadiusKm: string; previewAudioUrl: string; previewAttribution: string;
  previewSource: string; previewRightsConfirmed: boolean; priceRupees: string;
};
type Editor = { kind: "venue"; id?: string; draft: VenueDraft } | { kind: "artist"; id?: string; draft: ArtistDraft };

const blankVenue = (): VenueDraft => ({ id: "", name: "", city: "", area: "", type: "", capacity: "100", description: "", imageUrl: "", amenities: "", rules: "", minimumHours: "", priceRupees: "0", availabilityMode: "partner" });
const blankArtist = (): ArtistDraft => ({ id: "", name: "", city: "", genre: "", lineup: "", description: "", imageUrl: "", role: "", languages: "", performanceDurationMinutes: "", technicalNeeds: "", travelRadiusKm: "", previewAudioUrl: "", previewAttribution: "", previewSource: "", previewRightsConfirmed: false, priceRupees: "0" });

function splitLines(value: string) {
  return value.split(/[\n,]/).map(item => item.trim()).filter(Boolean);
}
function nullable(value: string) { return value.trim() || null; }
function httpsOrNull(value: string, label: string) {
  const candidate = value.trim();
  if (!candidate) return null;
  let parsed: URL;
  try { parsed = new URL(candidate); } catch { throw new Error(`${label} must be a valid HTTPS URL.`); }
  if (parsed.protocol !== "https:") throw new Error(`${label} must use HTTPS.`);
  return parsed.toString();
}
function optionalInteger(value: string, label: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) throw new Error(`${label} must be a whole number.`);
  return parsed;
}
function priceInPaise(value: string) {
  const rupees = Number(value);
  if (!Number.isFinite(rupees) || rupees < 0 || rupees * 100 > 2_147_483_647) throw new Error("Enter a valid price in rupees.");
  return Math.round(rupees * 100);
}
function makeId(value: string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 64) || "listing";
}
function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : "The request could not be completed. Please try again.";
}

export default function AdminCatalogue() {
  const utils = trpc.useUtils();
  const catalogue = trpc.catalogue.adminList.useQuery(undefined, { retry: false });
  const createVenue = trpc.catalogue.createVenue.useMutation();
  const updateVenue = trpc.catalogue.updateVenue.useMutation();
  const setVenueStatus = trpc.catalogue.setVenueStatus.useMutation();
  const createArtist = trpc.catalogue.createArtist.useMutation();
  const updateArtist = trpc.catalogue.updateArtist.useMutation();
  const setArtistStatus = trpc.catalogue.setArtistStatus.useMutation();
  const availability = trpc.marketplace.adminListAvailabilityRequests.useQuery(undefined, { retry: false });
  const setAvailability = trpc.marketplace.setAvailability.useMutation();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [statusBusy, setStatusBusy] = useState("");
  const [availabilityBusy, setAvailabilityBusy] = useState("");

  function editVenue(item?: Venue) {
    setError(""); setNotice("");
    setEditor({ kind: "venue", id: item?.id, draft: item ? {
      id: item.id, name: item.name, city: item.city, area: item.area, type: item.type,
      capacity: String(item.capacity), description: item.description ?? "", imageUrl: item.imageUrl ?? "",
      amenities: (item.amenities ?? []).join("\n"), rules: (item.rules ?? []).join("\n"),
      minimumHours: item.minimumHours == null ? "" : String(item.minimumHours),
      priceRupees: (item.pricePaise / 100).toFixed(2), availabilityMode: item.availabilityMode,
    } : blankVenue() });
  }
  function editArtist(item?: Artist) {
    setError(""); setNotice("");
    setEditor({ kind: "artist", id: item?.id, draft: item ? {
      id: item.id, name: item.name, city: item.city, genre: item.genre, lineup: item.lineup,
      description: item.description ?? "", imageUrl: item.imageUrl ?? "", role: item.role ?? "",
      languages: (item.languages ?? []).join("\n"),
      performanceDurationMinutes: item.performanceDurationMinutes == null ? "" : String(item.performanceDurationMinutes),
      technicalNeeds: item.technicalNeeds ?? "", travelRadiusKm: item.travelRadiusKm == null ? "" : String(item.travelRadiusKm),
      previewAudioUrl: item.previewAudioUrl ?? "", previewAttribution: item.previewAttribution ?? "",
      previewSource: item.previewSource ?? "", previewRightsConfirmed: item.previewRightsConfirmed,
      priceRupees: (item.pricePaise / 100).toFixed(2),
    } : blankArtist() });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    setSaving(true); setError(""); setNotice("");
    try {
      if (editor.kind === "venue") {
        const d = editor.draft;
        const input: VenueInput = {
          id: editor.id ?? (d.id.trim() || makeId(`${d.name}-${d.city}`)),
          name: d.name.trim(), city: d.city.trim(), area: d.area.trim(), type: d.type.trim(),
          capacity: Number(d.capacity), description: nullable(d.description), imageUrl: httpsOrNull(d.imageUrl, "Image URL"),
          amenities: splitLines(d.amenities), rules: splitLines(d.rules), minimumHours: optionalInteger(d.minimumHours, "Minimum hours"),
          pricePaise: priceInPaise(d.priceRupees), availabilityMode: d.availabilityMode,
        };
        if (editor.id) await updateVenue.mutateAsync({ ...input, id: editor.id });
        else await createVenue.mutateAsync(input);
      } else {
        const d = editor.draft;
        const input: ArtistInput = {
          id: editor.id ?? (d.id.trim() || makeId(`${d.name}-${d.city}`)),
          name: d.name.trim(), city: d.city.trim(), genre: d.genre.trim(), lineup: d.lineup.trim(),
          description: nullable(d.description), imageUrl: httpsOrNull(d.imageUrl, "Image URL"), role: nullable(d.role),
          languages: splitLines(d.languages), performanceDurationMinutes: optionalInteger(d.performanceDurationMinutes, "Performance duration"),
          technicalNeeds: nullable(d.technicalNeeds), travelRadiusKm: optionalInteger(d.travelRadiusKm, "Travel radius"),
          previewAudioUrl: httpsOrNull(d.previewAudioUrl, "Audio URL"), previewAttribution: nullable(d.previewAttribution),
          previewSource: httpsOrNull(d.previewSource, "Audio source URL"), previewRightsConfirmed: d.previewRightsConfirmed,
          pricePaise: priceInPaise(d.priceRupees),
        };
        if (editor.id) await updateArtist.mutateAsync({ ...input, id: editor.id });
        else await createArtist.mutateAsync(input);
      }
      await utils.catalogue.adminList.invalidate();
      setEditor(null);
      setNotice("Catalogue listing saved. New listings start as drafts.");
    } catch (cause) {
      setError(messageFrom(cause));
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(kind: "venue" | "artist", id: string, status: "draft" | "published" | "paused") {
    setStatusBusy(id); setError(""); setNotice("");
    try {
      if (kind === "venue") await setVenueStatus.mutateAsync({ id, status });
      else await setArtistStatus.mutateAsync({ id, status });
      await utils.catalogue.adminList.invalidate();
      setNotice(`Listing status changed to ${status}.`);
    } catch (cause) {
      setError(messageFrom(cause));
    } finally {
      setStatusBusy("");
    }
  }

  async function reviewAvailability(requestId: string, status: "available" | "unavailable") {
    setAvailabilityBusy(requestId); setError(""); setNotice("");
    try {
      await setAvailability.mutateAsync({ requestId, status });
      await utils.marketplace.adminListAvailabilityRequests.invalidate();
      setNotice(`Availability marked ${status}.`);
    } catch (cause) {
      setError(messageFrom(cause));
    } finally {
      setAvailabilityBusy("");
    }
  }

  const isBusy = saving || createVenue.isPending || updateVenue.isPending || createArtist.isPending || updateArtist.isPending;
  return <div className="rangrez-app">
    <header className="site-header">
      <Link className="wordmark" href="/" aria-label="Rangrez home"><span className="wordmark-mark" aria-hidden="true"><i /><i /><i /><i /></span><span>rangrez</span></Link>
      <Link className="quiet-link" href="/"><ArrowLeft size={15} /> Back to marketplace</Link>
    </header>
    <main className="section-pad" style={{ paddingTop: 34, paddingBottom: 80, maxWidth: 1180, margin: "0 auto" }}>
      <div className="section-kicker">Administration · Partner catalogue</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "end", gap: 20, flexWrap: "wrap", marginBottom: 28 }}>
        <div><h1 style={{ fontSize: "clamp(38px, 6vw, 64px)", margin: "8px 0" }}>Catalogue <em>manager.</em></h1><p className="route-intro" style={{ margin: 0 }}>Create and maintain venue and artist profiles. New listings are saved as drafts.</p></div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}><button className="primary-button" onClick={() => editVenue()}><Plus size={15} /> Add venue</button><button className="primary-button" onClick={() => editArtist()}><Plus size={15} /> Add artist</button></div>
      </div>

      {error && <div role="alert" style={alertStyle}><strong>Couldn’t complete that action.</strong><span>{error}</span></div>}
      {notice && <p role="status" style={noticeStyle}>{notice}</p>}
      {catalogue.isLoading ? <p role="status" style={panelStyle}><LoaderCircle className="spin" size={18} /> Loading catalogue…</p>
        : catalogue.isError ? <div role="alert" style={alertStyle}><strong>Admin catalogue unavailable</strong><span>{messageFrom(catalogue.error)}</span><p>Sign in with an administrator account, then refresh this page. Catalogue changes require server authorization.</p><button className="link-button" onClick={() => void catalogue.refetch()}>Try again</button></div>
          : catalogue.data ? <>
            <section style={{ marginBottom: 34 }}><SectionTitle title="Venues" count={catalogue.data.venues.length} /><ListingGrid>{catalogue.data.venues.map(item => <ListingCard key={item.id} id={item.id} name={item.name} location={`${item.area}, ${item.city}`} detail={`${item.type} · ${item.capacity} guests · ₹${(item.pricePaise / 100).toLocaleString("en-IN")}`} status={item.status} busy={statusBusy === item.id} onEdit={() => editVenue(item)} onStatus={status => void changeStatus("venue", item.id, status)} />)}{catalogue.data.venues.length === 0 && <Empty kind="venues" />}</ListingGrid></section>
            <section><SectionTitle title="Artists" count={catalogue.data.artists.length} /><ListingGrid>{catalogue.data.artists.map(item => <ListingCard key={item.id} id={item.id} name={item.name} location={item.city} detail={`${item.genre} · ${item.lineup} · ₹${(item.pricePaise / 100).toLocaleString("en-IN")}`} status={item.status} busy={statusBusy === item.id} onEdit={() => editArtist(item)} onStatus={status => void changeStatus("artist", item.id, status)} audio={!!item.previewAudioUrl} />)}{catalogue.data.artists.length === 0 && <Empty kind="artists" />}</ListingGrid></section>
          </> : null}
      <section style={{ marginTop: 38 }}>
        <SectionTitle title="Availability review" count={availability.data?.length ?? 0} />
        <p style={{ color: "var(--ink-soft)", fontSize: 12, margin: "-4px 0 14px" }}>Review pending partner availability requests before they expire.</p>
        {availability.isLoading ? <p role="status" style={panelStyle}><LoaderCircle className="spin" size={18} /> Loading pending requests…</p>
          : availability.isError ? <div role="alert" style={alertStyle}><strong>Availability requests unavailable</strong><span>{messageFrom(availability.error)}</span><button className="link-button" onClick={() => void availability.refetch()}>Try again</button></div>
            : availability.data?.length ? <div style={{ display: "grid", gap: 10 }}>{availability.data.map(request => <AvailabilityCard key={request.requestId} request={request} busy={availabilityBusy === request.requestId} onReview={status => void reviewAvailability(request.requestId, status)} />)}</div>
              : <p style={panelStyle}>No pending, unexpired availability requests.</p>}
      </section>
    </main>
    {editor && <div style={overlayStyle} role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !isBusy) setEditor(null); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="editor-title" style={dialogStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "start", marginBottom: 20 }}><div><div className="section-kicker">{editor.id ? "Edit listing" : "New draft"}</div><h2 id="editor-title" style={{ margin: "5px 0", fontSize: 34 }}>{editor.kind === "venue" ? "Venue profile" : "Artist profile"}</h2></div><button className="link-button" type="button" aria-label="Close editor" disabled={isBusy} onClick={() => setEditor(null)}><X size={20} /></button></div>
        <form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
          {!editor.id && <Field label="Catalogue ID" hint="Optional. Generated from the profile name and city if left blank."><input value={editor.draft.id} onChange={e => updateDraft(editor, setEditor, "id", e.target.value)} placeholder="jaipur-amber-courtyard" /></Field>}
          {editor.kind === "venue" ? <VenueFields editor={editor} setEditor={setEditor} /> : <ArtistFields editor={editor} setEditor={setEditor} />}
          {error && <p role="alert" style={{ color: "var(--verm-dark)", margin: 0, fontSize: 13 }}>{error}</p>}
          <div style={{ display: "flex", gap: 10, justifyContent: "end", paddingTop: 12, borderTop: "1px solid var(--line)" }}><button type="button" className="link-button" disabled={isBusy} onClick={() => setEditor(null)}>Cancel</button><button className="primary-button" type="submit" disabled={isBusy}><Save size={15} /> {isBusy ? "Saving…" : editor.id ? "Save profile" : "Create draft"}</button></div>
        </form>
      </section>
    </div>}
  </div>;
}

function updateDraft<K extends keyof VenueDraft & keyof ArtistDraft>(editor: Editor, setEditor: (editor: Editor | null) => void, key: K, value: VenueDraft[K] & ArtistDraft[K]) {
  if (editor.kind === "venue") setEditor({ ...editor, draft: { ...editor.draft, [key]: value } });
  else setEditor({ ...editor, draft: { ...editor.draft, [key]: value } });
}

function VenueFields({ editor, setEditor }: { editor: Extract<Editor, { kind: "venue" }>; setEditor: (editor: Editor | null) => void }) {
  const d = editor.draft; const set = <K extends keyof VenueDraft>(key: K, value: VenueDraft[K]) => setEditor({ ...editor, draft: { ...d, [key]: value } });
  return <>
    <div style={fieldGrid}><Field label="Venue name"><input required maxLength={160} value={d.name} onChange={e => set("name", e.target.value)} /></Field><Field label="City"><input required maxLength={80} value={d.city} onChange={e => set("city", e.target.value)} /></Field></div>
    <div style={fieldGrid}><Field label="Area"><input required maxLength={120} value={d.area} onChange={e => set("area", e.target.value)} /></Field><Field label="Venue type"><input required maxLength={80} placeholder="Garden, banquet hall…" value={d.type} onChange={e => set("type", e.target.value)} /></Field></div>
    <div style={fieldGrid}><Field label="Capacity (guests)"><input type="number" min="1" step="1" required value={d.capacity} onChange={e => set("capacity", e.target.value)} /></Field><Field label="Minimum hours"><input type="number" min="1" step="1" value={d.minimumHours} onChange={e => set("minimumHours", e.target.value)} /></Field><Field label="Price (₹)"><input type="number" min="0" step="0.01" required value={d.priceRupees} onChange={e => set("priceRupees", e.target.value)} /></Field></div>
    <Field label="Image URL" hint="Use a publicly accessible HTTPS URL."><input type="url" placeholder="https://…" value={d.imageUrl} onChange={e => set("imageUrl", e.target.value)} /></Field>
    <Field label="Description"><textarea rows={3} maxLength={10000} value={d.description} onChange={e => set("description", e.target.value)} /></Field>
    <div style={fieldGrid}><Field label="Amenities" hint="One item per line or comma separated."><textarea rows={3} value={d.amenities} onChange={e => set("amenities", e.target.value)} /></Field><Field label="Rules" hint="One item per line or comma separated."><textarea rows={3} value={d.rules} onChange={e => set("rules", e.target.value)} /></Field></div>
    <Field label="Availability workflow" hint="The marketplace does not auto-confirm bookings."><select value={d.availabilityMode} onChange={e => set("availabilityMode", e.target.value as VenueDraft["availabilityMode"])}>{editor.id && d.availabilityMode === "instant" && <option value="instant">Legacy value · manual confirmation only</option>}<option value="partner">Partner confirms</option><option value="manual">Manual coordination</option></select></Field>
  </>;
}

function ArtistFields({ editor, setEditor }: { editor: Extract<Editor, { kind: "artist" }>; setEditor: (editor: Editor | null) => void }) {
  const d = editor.draft; const set = <K extends keyof ArtistDraft>(key: K, value: ArtistDraft[K]) => setEditor({ ...editor, draft: { ...d, [key]: value } });
  return <>
    <div style={fieldGrid}><Field label="Artist / group name"><input required maxLength={160} value={d.name} onChange={e => set("name", e.target.value)} /></Field><Field label="City"><input required maxLength={80} value={d.city} onChange={e => set("city", e.target.value)} /></Field></div>
    <div style={fieldGrid}><Field label="Genre"><input required maxLength={100} placeholder="Sufi, indie…" value={d.genre} onChange={e => set("genre", e.target.value)} /></Field><Field label="Lineup"><input required maxLength={160} placeholder="Solo, trio…" value={d.lineup} onChange={e => set("lineup", e.target.value)} /></Field></div>
    <div style={fieldGrid}><Field label="Role / act description"><input maxLength={300} value={d.role} onChange={e => set("role", e.target.value)} /></Field><Field label="Languages" hint="One per line or comma separated."><textarea rows={2} value={d.languages} onChange={e => set("languages", e.target.value)} /></Field></div>
    <div style={fieldGrid}><Field label="Set duration (minutes)"><input type="number" min="1" step="1" value={d.performanceDurationMinutes} onChange={e => set("performanceDurationMinutes", e.target.value)} /></Field><Field label="Travel radius (km)"><input type="number" min="0" step="1" value={d.travelRadiusKm} onChange={e => set("travelRadiusKm", e.target.value)} /></Field><Field label="Price (₹)"><input type="number" min="0" step="0.01" required value={d.priceRupees} onChange={e => set("priceRupees", e.target.value)} /></Field></div>
    <Field label="Image URL" hint="Use a publicly accessible HTTPS URL."><input type="url" placeholder="https://…" value={d.imageUrl} onChange={e => set("imageUrl", e.target.value)} /></Field>
    <Field label="Profile description"><textarea rows={3} maxLength={10000} value={d.description} onChange={e => set("description", e.target.value)} /></Field>
    <Field label="Technical needs"><textarea rows={2} maxLength={10000} value={d.technicalNeeds} onChange={e => set("technicalNeeds", e.target.value)} /></Field>
    <section style={{ ...panelStyle, padding: 16, display: "grid", gap: 12 }}><strong>Audio preview · optional</strong><Field label="Audio URL" hint="Use an HTTPS URL. Add the rights, attribution and source below before publishing."><input type="url" placeholder="https://…/preview.mp3" value={d.previewAudioUrl} onChange={e => set("previewAudioUrl", e.target.value)} /></Field><Field label="Attribution"><input maxLength={2000} placeholder="Artist or rights holder credit" value={d.previewAttribution} onChange={e => set("previewAttribution", e.target.value)} /></Field><Field label="Source URL"><input type="url" placeholder="https://…" value={d.previewSource} onChange={e => set("previewSource", e.target.value)} /></Field><label style={{ display: "flex", gap: 9, alignItems: "start", fontSize: 12, lineHeight: 1.5 }}><input type="checkbox" checked={d.previewRightsConfirmed} onChange={e => set("previewRightsConfirmed", e.target.checked)} />I confirm Rangrez has permission to use this audio preview.</label></section>
  </>;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) { return <label style={{ display: "grid", gap: 6, color: "var(--ink-soft)", fontSize: 12, fontWeight: 600 }}>{label}{hint && <small style={{ fontWeight: 400 }}>{hint}</small>}{children}</label>; }
function SectionTitle({ title, count }: { title: string; count: number }) { return <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: "1px solid var(--line-dark)", marginBottom: 14, paddingBottom: 8 }}><h2 style={{ margin: 0, fontSize: 28 }}>{title}</h2><span style={{ color: "var(--ink-soft)", fontSize: 12 }}>{count} total</span></div>; }
function ListingGrid({ children }: { children: ReactNode }) { return <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 310px), 1fr))", gap: 12 }}>{children}</div>; }
function ListingCard({ id, name, location, detail, status, busy, onEdit, onStatus, audio }: { id: string; name: string; location: string; detail: string; status: string; busy: boolean; onEdit: () => void; onStatus: (status: "draft" | "published" | "paused") => void; audio?: boolean }) {
  return <article style={{ ...panelStyle, padding: 18, display: "grid", gap: 12 }}><div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}><div><div className="section-kicker">{location}</div><h3 style={{ fontSize: 21, margin: "5px 0" }}>{name}</h3><p style={{ fontSize: 12, color: "var(--ink-soft)", margin: 0 }}>{detail}</p>{audio && <small style={{ display: "block", marginTop: 8 }}>Audio preview configured</small>}</div><span style={{ alignSelf: "start", padding: "5px 8px", borderRadius: 99, background: status === "published" ? "#e4eee2" : "#f1eadb", fontSize: 10, textTransform: "uppercase", letterSpacing: ".08em" }}>{status}</span></div><small style={{ color: "var(--ink-soft)" }}>ID: {id}</small><div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}><button className="link-button" onClick={onEdit}>Edit profile</button><select aria-label={`Set ${name} status`} value={status} disabled={busy} onChange={e => onStatus(e.target.value as "draft" | "published" | "paused")}><option value="draft">Draft</option><option value="published">Published</option><option value="paused">Paused</option></select>{busy && <LoaderCircle className="spin" size={15} aria-label="Updating status" />}</div></article>;
}
function AvailabilityCard({ request, busy, onReview }: { request: AvailabilityRequest; busy: boolean; onReview: (status: "available" | "unavailable") => void }) {
  const eventWhen = [request.eventDate, request.eventTime].filter(Boolean).join(" · ");
  const expires = request.expiresAt ? new Date(request.expiresAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "unknown";
  return <article style={{ ...panelStyle, padding: 16, display: "grid", gap: 12 }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 16, flexWrap: "wrap" }}>
      <div><div className="section-kicker">{request.city} · {request.occasion}</div><h3 style={{ fontSize: 19, margin: "5px 0" }}>{eventWhen || "Event time not specified"}</h3><p style={{ fontSize: 12, color: "var(--ink-soft)", margin: 0 }}>{request.guestCount} guests · {request.style} · Budget ₹{(request.budgetPaise / 100).toLocaleString("en-IN")}</p></div>
      <div style={{ color: "var(--ink-soft)", fontSize: 11, textAlign: "right" }}>Pending · expires {expires}</div>
    </div>
    <p style={{ margin: 0, fontSize: 12 }}>{request.venueName ? `Venue: ${request.venueName}` : "No venue selected"}{request.artistName ? ` · Artist: ${request.artistName}` : " · No artist selected"}</p>
    <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}><button className="primary-button" disabled={busy} onClick={() => onReview("available")}>{busy ? "Saving…" : "Mark available"}</button><button className="link-button" disabled={busy} onClick={() => onReview("unavailable")}>Mark unavailable</button></div>
  </article>;
}
function Empty({ kind }: { kind: string }) { return <p style={panelStyle}>No {kind} yet. Use the add button to create the first draft.</p>; }

const fieldGrid: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", gap: 12 };
const panelStyle: React.CSSProperties = { border: "1px solid var(--line)", borderRadius: 8, padding: 18, background: "var(--white)" };
const alertStyle: React.CSSProperties = { ...panelStyle, borderColor: "#d78d7f", color: "var(--verm-dark)", display: "grid", gap: 7, marginBottom: 16 };
const noticeStyle: React.CSSProperties = { ...panelStyle, color: "var(--ink-soft)", marginBottom: 16 };
const overlayStyle: React.CSSProperties = { position: "fixed", inset: 0, zIndex: 100, background: "rgba(25, 22, 19, .55)", padding: 16, display: "grid", placeItems: "center" };
const dialogStyle: React.CSSProperties = { width: "min(100%, 760px)", maxHeight: "min(92vh, 940px)", overflowY: "auto", background: "var(--paper)", borderRadius: 10, border: "1px solid var(--line)", padding: "clamp(18px, 4vw, 32px)", boxShadow: "0 24px 80px rgba(0,0,0,.2)" };

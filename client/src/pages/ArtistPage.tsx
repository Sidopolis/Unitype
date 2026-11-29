import { ArrowLeft, ArrowRight, Check, MapPin, Mic2, Music2, Users } from "lucide-react";
import { Link, useLocation } from "wouter";
import { SiteChrome, RouteIntro } from "@/components/SiteChrome";
import { Button } from "@/components/ui/button";
import { sessionKeys, writeIdSession } from "@/lib/session";
import { trpc } from "@/lib/trpc";
import { showcaseArtists } from "@/lib/showcase-catalogue";

const money = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

export default function ArtistPage() {
  const [location, navigate] = useLocation();
  const id = location.split("?")[0].split("/").filter(Boolean).pop();
  const catalogue = trpc.catalogue.list.useQuery();
  const liveArtist = catalogue.data?.artists.find(item => item.id === id);
  const artist = liveArtist ?? showcaseArtists.find(item => item.id === id);
  const isSample = !liveArtist && !!artist;

  if (catalogue.isLoading) return <SiteChrome><section className="detail-page section-pad"><p role="status">Loading artist profile…</p></section></SiteChrome>;
  if (catalogue.isError) return <SiteChrome><section className="detail-page section-pad"><RouteIntro eyebrow="Catalogue unavailable" title="Artist profile" accent="could not be loaded." description="Check your connection and try again." /><button className="link-button" onClick={() => void catalogue.refetch()}>Try again</button></section></SiteChrome>;
  if (!artist) return <SiteChrome><section className="detail-page section-pad"><Link className="back-link" href="/"><ArrowLeft size={15} /> Back to discovery</Link><RouteIntro eyebrow="Artist unavailable" title="This artist" accent="is not currently listed." description="Only artists published in the Rangrez catalogue can be selected." /><Button className="primary-button" onClick={() => navigate("/")}>Browse artists <ArrowRight size={15} /></Button></section></SiteChrome>;

  const previewUrl = artist.previewRightsConfirmed && artist.previewAudioUrl?.startsWith("https://") ? artist.previewAudioUrl : null;
  const addToEvent = () => {
    writeIdSession(sessionKeys.artist, artist.id);
    navigate("/#how-it-works");
  };

  return <SiteChrome>
    <section className="detail-page section-pad">
      <Link className="back-link" href="/"><ArrowLeft size={15} /> Back to discovery</Link>
      <div className="detail-hero artist-detail">
        <div className="detail-image artist-profile-art">
          {artist.imageUrl?.startsWith("https://") ? <img src={artist.imageUrl} alt={`${artist.name} artist profile`} /> : <div className="profile-art-placeholder artist-profile-placeholder"><Mic2 size={28} /><span>{artist.genre}</span></div>}
        </div>
        <div className="detail-copy">
          <RouteIntro eyebrow={`Artist · ${artist.genre} · ${artist.city}`} title={artist.name} accent="bring the sound you want." description={artist.description || "This artist is adding their full profile. Set details and availability are confirmed after you send an event brief."} />
          <div className="detail-actions">{isSample ? <span className="section-kicker">Sample preview listing</span> : <Button className="primary-button" onClick={addToEvent}><Mic2 size={16} /> Add to my event</Button>}</div>
          <div className="detail-stats"><span><Users size={15} /> {artist.lineup}</span><span><MapPin size={15} /> {artist.city}</span>{artist.travelRadiusKm ? <span>Travels up to {artist.travelRadiusKm} km</span> : null}</div>
        </div>
      </div>
      <div className="detail-grid">
        <article className="paper-card detail-card"><span className="section-kicker">Artist preview</span><h2>Hear the<br /><em>actual set.</em></h2>{previewUrl ? <audio className="artist-audio-player" controls preload="none" src={previewUrl}>Your browser does not support audio playback.</audio> : <p>This artist has not added a rights-cleared audio preview yet.</p>}{artist.previewAttribution ? <small className="audio-attribution">{artist.previewAttribution}{artist.previewSource ? ` · ${artist.previewSource}` : ""}</small> : null}</article>
        <aside className="paper-card detail-card"><span className="section-kicker">Starting price</span><h3>{money(artist.pricePaise)} per event</h3><p>{isSample ? "This is an example listing for the site preview. It is not a real partner offer." : "This is the artist’s published starting price. Set length, travel, technical needs and date availability are confirmed before any payment."}</p>{!isSample && <Button className="primary-button full-width" onClick={addToEvent}>Add to my event <ArrowRight size={15} /></Button>}</aside>
        <article className="paper-card detail-card"><span className="section-kicker">Performance details</span><h3>{artist.role || artist.lineup}</h3>{artist.performanceDurationMinutes ? <p>{artist.performanceDurationMinutes} minutes of performance time.</p> : null}{artist.languages?.length ? <p>Languages: {artist.languages.join(", ")}</p> : null}{artist.technicalNeeds ? <p>Technical needs: {artist.technicalNeeds}</p> : <p>Technical needs will be confirmed with the artist.</p>}</article>
      </div>
    </section>
  </SiteChrome>;
}

import { artists as sampleArtists, venue as sampleVenue } from "@shared/demo-catalogue";

/** Clearly marked presentation content used only when the connected catalogue is empty. */
export const showcaseVenue = {
  id: sampleVenue.id,
  name: sampleVenue.name,
  city: sampleVenue.city,
  area: sampleVenue.area,
  type: sampleVenue.type,
  capacity: sampleVenue.capacity,
  description: sampleVenue.description,
  imageUrl: sampleVenue.image,
  amenities: sampleVenue.amenities,
  rules: sampleVenue.rules,
  minimumHours: sampleVenue.minimumHours,
  pricePaise: sampleVenue.price * 100,
  availabilityMode: "partner" as const,
};

export const showcaseArtists = sampleArtists.map((artist, index) => ({
  id: artist.id,
  name: artist.name,
  city: "Jaipur",
  genre: artist.genre,
  lineup: artist.lineup,
  description: artist.description,
  imageUrl: artist.image,
  role: artist.role,
  languages: artist.languages,
  performanceDurationMinutes: index === 2 ? 120 : 90,
  technicalNeeds: artist.needs.join(" · "),
  travelRadiusKm: index === 1 ? 25 : index === 2 ? 60 : 40,
  previewAudioUrl: null,
  previewAttribution: null,
  previewSource: null,
  previewRightsConfirmed: false,
  pricePaise: artist.price * 100,
}));

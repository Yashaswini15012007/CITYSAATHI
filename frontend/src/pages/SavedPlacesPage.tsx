import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Bookmark, Compass, Edit3, MapPin, Plus, Trash2 } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { InputField } from "@/components/InputField";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { MapContainer, type MapMarker } from "@/components/MapContainer";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SearchBar } from "@/components/SearchBar";
import { SecondaryButton } from "@/components/SecondaryButton";
import { StatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/hooks/useToast";
import {
  createSavedLocation,
  deleteSavedLocation,
  fetchSavedLocations,
  updateSavedLocation,
} from "@/services/companionService";
import {
  LOCATION_CATEGORIES,
  type ApiError,
  type LocationCategory,
  type SavedLocation,
} from "@/types/api";

const CHENNAI_COORDINATE_PRESETS = [
  { label: "Guindy / Anna Univ", lat: 13.0108, lng: 80.2354 },
  { label: "Chennai Central", lat: 13.0827, lng: 80.2707 },
  { label: "Egmore", lat: 13.0732, lng: 80.2609 },
  { label: "Adyar", lat: 13.0012, lng: 80.2565 },
  { label: "Velachery", lat: 12.9815, lng: 80.218 },
];

export function SavedPlacesPage() {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialCat = searchParams.get("category");
  const validInitialCat = LOCATION_CATEGORIES.includes(
    initialCat as LocationCategory
  )
    ? (initialCat as LocationCategory)
    : "College";

  const [locations, setLocations] = useState<SavedLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("All");

  const [formOpen, setFormOpen] = useState(Boolean(initialCat));
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<LocationCategory>(validInitialCat);
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<SavedLocation | null>(null);

  const loadLocations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await fetchSavedLocations();
      setLocations(items);
    } catch (err) {
      setError((err as ApiError).message || "Unable to load saved locations.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLocations();
  }, [loadLocations]);

  const filteredLocations = useMemo(() => {
    return locations.filter((item) => {
      const matchesCat =
        activeCategory === "All" || item.category === activeCategory;
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.address.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [locations, activeCategory, search]);

  const mapMarkers: MapMarker[] = useMemo(() => {
    return filteredLocations
      .filter((loc) => loc.latitude !== null && loc.longitude !== null)
      .map((loc) => ({
        id: String(loc.id),
        label: `${loc.name} · ${loc.category}`,
        lat: loc.latitude as number,
        lng: loc.longitude as number,
      }));
  }, [filteredLocations]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setCategory(validInitialCat);
    setAddress("");
    setLatitude("");
    setLongitude("");
    setNotes("");
    setFormError(null);
  };

  const handleOpenEdit = (loc: SavedLocation) => {
    setEditingId(loc.id);
    setName(loc.name);
    setCategory(loc.category);
    setAddress(loc.address);
    setLatitude(loc.latitude !== null ? String(loc.latitude) : "");
    setLongitude(loc.longitude !== null ? String(loc.longitude) : "");
    setNotes(loc.notes || "");
    setFormError(null);
    setFormOpen(true);
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);

    if (name.trim().length < 2 || address.trim().length < 2) {
      setFormError("Location name and address must be at least 2 characters.");
      return;
    }

    const parsedLat = latitude.trim() ? Number(latitude) : null;
    const parsedLng = longitude.trim() ? Number(longitude) : null;
    if (
      (parsedLat !== null && (Number.isNaN(parsedLat) || parsedLat < -90 || parsedLat > 90)) ||
      (parsedLng !== null && (Number.isNaN(parsedLng) || parsedLng < -180 || parsedLng > 180))
    ) {
      setFormError("Enter valid latitude (-90 to 90) and longitude (-180 to 180).");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        category,
        address: address.trim(),
        latitude: parsedLat,
        longitude: parsedLng,
        notes: notes.trim() || null,
      };
      if (editingId !== null) {
        await updateSavedLocation(editingId, payload);
        showToast({
          tone: "success",
          title: "Location updated",
          message: `${payload.name} updated successfully.`,
        });
      } else {
        await createSavedLocation(payload);
        showToast({
          tone: "success",
          title: "Location saved",
          message: `${payload.name} added to your Saved Places.`,
        });
      }
      resetForm();
      setFormOpen(false);
      await loadLocations();
    } catch (err) {
      setFormError((err as ApiError).message || "Could not save location.");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteSavedLocation(deleteTarget.id);
      showToast({
        tone: "info",
        title: "Location removed",
        message: `${deleteTarget.name} was deleted.`,
      });
      setDeleteTarget(null);
      await loadLocations();
    } catch (err) {
      showToast({
        tone: "error",
        title: "Delete failed",
        message: (err as ApiError).message,
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <StatusBadge label="Student Space · Saved Places" tone="info" />
          <h1 className="mt-2 text-xl font-bold text-navy-900 sm:text-2xl">
            Saved Places
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Bookmark your college, hostel, mess, hospital, ATM, and railway station.
          </p>
        </div>
        <PrimaryButton
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => {
            resetForm();
            setFormOpen((prev) => !prev);
          }}
        >
          {formOpen && editingId === null ? "Close Form" : "Add Location"}
        </PrimaryButton>
      </div>

      {formOpen && (
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-card"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-navy-900">
              {editingId !== null ? "Edit Saved Location" : "Add New Location"}
            </h2>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setFormOpen(false);
              }}
              className="text-xs font-semibold text-slate-500 hover:text-navy-800"
            >
              Cancel
            </button>
          </div>

          {formError && <ErrorState title="Validation error" message={formError} />}

          <div className="grid gap-4 sm:grid-cols-2">
            <InputField
              label="Location Name"
              placeholder="e.g., CEG Hostel Block B"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <div className="space-y-1.5">
              <label
                htmlFor="location-category"
                className="block text-sm font-medium text-navy-800"
              >
                Category
              </label>
              <select
                id="location-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as LocationCategory)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-navy-900 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20"
              >
                {LOCATION_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <InputField
            label="Address / Landmark"
            placeholder="e.g., Sardar Patel Road, Guindy, Chennai"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500">
                Quick Chennai pin presets:
              </span>
              {CHENNAI_COORDINATE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setLatitude(String(preset.lat));
                    setLongitude(String(preset.lng));
                  }}
                  className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-navy-700 hover:bg-accent-50 hover:text-accent-700"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <InputField
                label="Latitude (optional)"
                type="number"
                step="any"
                placeholder="13.0108"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
              />
              <InputField
                label="Longitude (optional)"
                type="number"
                step="any"
                placeholder="80.2354"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
              />
              <InputField
                label="Notes (optional)"
                placeholder="e.g., Open 7 AM - 10 PM"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <SecondaryButton
              onClick={() => {
                resetForm();
                setFormOpen(false);
              }}
            >
              Cancel
            </SecondaryButton>
            <PrimaryButton type="submit" loading={saving}>
              {editingId !== null ? "Update Location" : "Save Location"}
            </PrimaryButton>
          </div>
        </form>
      )}

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft">
        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search saved places by name, address, or category..."
        />
        <div className="flex flex-wrap gap-2">
          {["All", ...LOCATION_CATEGORIES].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`min-h-[34px] rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                activeCategory === cat
                  ? "border-accent-600 bg-accent-50 text-accent-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {error && <ErrorState title="Could not load places" message={error} onRetry={loadLocations} />}

      {loading ? (
        <LoadingIndicator label="Loading saved locations..." />
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="space-y-3 lg:col-span-3">
            {filteredLocations.length === 0 ? (
              <EmptyState
                icon={Bookmark}
                title="No saved places found"
                description="Add your college, hostel, mess, ATM, or hospital so you can reuse them in ARRIVE journey planning."
              />
            ) : (
              filteredLocations.map((loc) => (
                <div
                  key={loc.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft"
                >
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-navy-900">
                          {loc.name}
                        </h3>
                        <StatusBadge label={loc.category} tone="info" />
                      </div>
                      <p className="flex items-center gap-1.5 text-xs text-slate-600">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-accent-600" />
                        <span>{loc.address}</span>
                      </p>
                      {loc.notes && (
                        <p className="text-xs text-slate-500">{loc.notes}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <SecondaryButton
                        className="min-h-[36px] px-3 py-1.5 text-xs"
                        leftIcon={<Compass className="h-3.5 w-3.5 text-accent-600" />}
                        onClick={() => {
                          const params = new URLSearchParams({ destination: loc.name });
                          if (loc.latitude !== null && loc.longitude !== null) {
                            params.set("destLat", String(loc.latitude));
                            params.set("destLng", String(loc.longitude));
                          }
                          navigate(`/arrive?${params.toString()}`);
                        }}
                      >
                        Use in Journey
                      </SecondaryButton>
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(loc)}
                        aria-label={`Edit ${loc.name}`}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-navy-700 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(loc)}
                        aria-label={`Delete ${loc.name}`}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="lg:col-span-2">
            <MapContainer
              title="Saved Places Map"
              subtitle={
                mapMarkers.length > 0
                  ? `${mapMarkers.length} pinned location(s)`
                  : "Locations with coordinates appear here"
              }
              markers={mapMarkers}
              heightClassName="h-72 sm:h-80 lg:h-[420px]"
            />
          </div>
        </div>
      )}

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title="Delete saved location?"
        description={`Are you sure you want to remove "${deleteTarget?.name || ""}" from your Saved Places?`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

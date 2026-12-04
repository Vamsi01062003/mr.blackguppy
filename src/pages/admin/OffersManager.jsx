import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";
import { compressImage } from "../../lib/imageCompression";
import { OFFER_BUCKET, imageUrl, money, chosenKey } from "../../lib/offerShowcase";
import "./offersManager.css";



function istParts(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(d);

  const get = key => parts.find(p => p.type === key)?.value || "";
  const hour = Number(get("hour"));

  return {
    date: `${get("day")}-${get("month")}-${get("year")}`,
    time: `${String(hour % 12 || 12).padStart(2, "0")}:${get("minute")}`,
    period: hour >= 12 ? "PM" : "AM"
  };
}

function formatDateInput(value) {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  return [
    digits.slice(0, 2),
    digits.slice(2, 4),
    digits.slice(4, 8)
  ].filter(Boolean).join("-");
}

function formatTimeInput(value) {
  const digits = value.replace(/\D/g, "").slice(0, 4);
  return [
    digits.slice(0, 2),
    digits.slice(2, 4)
  ].filter(Boolean).join(":");
}

function endToISO(date, time, period) {
  if (!date.trim()) {
    if (time.trim()) throw new Error("Enter an end date.");
    return null;
  }

  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(date);
  if (!match) throw new Error("Use DD-MM-YYYY.");

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  const check = new Date(Date.UTC(year, month - 1, day));

  if (
    year < 100 ||
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new Error("Enter a valid end date.");
  }

  const tm = /^(0?[1-9]|1[0-2]):([0-5]\d)$/.exec(
    time.trim() || "11:59"
  );

  if (!tm) throw new Error("Use a valid HH:MM time.");

  const hour = Number(tm[1]) % 12 +
    ((!time.trim() || period === "PM") ? 12 : 0);

  return new Date(
    Date.UTC(year, month - 1, day, hour, Number(tm[2]))
    - 330 * 60000
  ).toISOString();
}

const SLOT_NAMES = ["Main image", "Slide 2", "Slide 3"];


const QUICK_TEMPLATES = [
  {
    name: "New arrival",
    title: "Just arrived at Mr Black Guppy",
    description: "Discover our latest aquatic arrivals. Message us to confirm availability."
  },
  {
    name: "Special offer",
    title: "Limited-time aquarium offer",
    description: "A special offer for our aquarium community. Contact us for details."
  },
  {
    name: "Announcement",
    title: "An update from Mr Black Guppy",
    description: "Stay tuned for our latest aquarium news and updates."
  },
  {
    name: "Best seller",
    title: "Best seller of the week",
    description: "One of our customer favourites this week. Ask us about availability."
  }
];

const emptySlide = id => ({
  id,
  title: "",
  description: "",
  image_url: "",
  is_active: false,
  starts_at: null,
  ends_at: null
});

export default function OffersManager() {
  const [slides, setSlides] = useState(
    [1, 2, 3].map(emptySlide)
  );

  const [slot, setSlot] = useState(1);
  const [activeTemplate, setActiveTemplate] = useState("");
  const [form, setForm] = useState(emptySlide(1));
  const [now, setNow] = useState(Date.now());

  const [endDate, setEndDate] = useState("");
  const [endTime, setEndTime] = useState("");
  const [endPeriod, setEndPeriod] = useState("PM");

  const [file, setFile] = useState(null);
  const [catalogue, setCatalogue] = useState([]);
  const [refs, setRefs] = useState([]);
  const [duration, setDuration] = useState(5);

  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const timer = window.setInterval(
      () => setNow(Date.now()), 1000
    );

    return () => window.clearInterval(timer);
  }, []);

  function loadSlide(row) {
    setActiveTemplate("");
    setSlot(row.id);
    setForm({ ...emptySlide(row.id), ...row });

    const end = istParts(row.ends_at);

    setEndDate(end?.date || "");
    setEndTime(end?.time || "");
    setEndPeriod(end?.period || "PM");

    setFile(null);
  }

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const [slideResult, settings, fish, plants] =
          await Promise.all([
            supabase.from("offer_slides")
              .select("*")
              .order("id"),

            supabase.from("offer_showcase")
              .select("product_refs,slide_interval_seconds")
              .eq("id", 1)
              .single(),

            supabase.from("fish_products")
              .select("id,name,price,image_url,stock")
              .order("created_at", { ascending: false }),

            supabase.from("plant_accessory_products")
              .select("id,name,price,image_url,stock")
              .order("created_at", { ascending: false })
          ]);

        if (!active) return;

        const issue =
          slideResult.error ||
          settings.error ||
          fish.error ||
          plants.error;

        if (issue) throw issue;

        const rows = [1, 2, 3].map(id => ({
          ...emptySlide(id),
          ...(slideResult.data || []).find(
            row => row.id === id
          )
        }));

        setSlides(rows);
        loadSlide(rows[0]);

        setRefs(
          Array.isArray(settings.data.product_refs)
            ? settings.data.product_refs
            : []
        );

        setDuration(
          settings.data.slide_interval_seconds || 5
        );

        setCatalogue([
          ...(fish.data || []).map(row => ({
            ...row, type: "fish"
          })),
          ...(plants.data || []).map(row => ({
            ...row, type: "plants"
          }))
        ]);

      } catch (err) {
        if (active) {
          setError(err.message || "Unable to load offers.");
          setLoadFailed(true);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();

    return () => { active = false; };
  }, []);

  const change = (key, value) => {
    setForm(current => ({
      ...current,
      [key]: value
    }));
  };

  const selected = useMemo(
    () => new Set(
      refs.map(ref => chosenKey(ref.type, ref.id))
    ),
    [refs]
  );

  const byKey = useMemo(
    () => new Map(
      catalogue.map(item => [
        chosenKey(item.type, item.id), item
      ])
    ),
    [catalogue]
  );

  const selectedRows = refs
    .map(ref => byKey.get(chosenKey(ref.type, ref.id)))
    .filter(Boolean);

  const filtered = catalogue.filter(item =>
    (type === "all" || item.type === type) &&
    (item.name || "").toLowerCase()
      .includes(search.toLowerCase())
  ).slice(0, 100);

  function toggle(item) {
    const key = chosenKey(item.type, item.id);

    setRefs(current =>
      current.some(ref =>
        chosenKey(ref.type, ref.id) === key
      )
        ? current.filter(ref =>
            chosenKey(ref.type, ref.id) !== key
          )
        : [...current, {
            type: item.type,
            id: item.id
          }]
    );
  }

  function selectSlide(id) {
    if (busy || id === slot) return;

    const original = slides.find(row => row.id === slot);
    const originalEnd = istParts(original?.ends_at);

    const dirty =
      file ||
      form.title !== original?.title ||
      form.description !== original?.description ||
      form.is_active !== original?.is_active ||
      endDate !== (originalEnd?.date || "") ||
      endTime !== (originalEnd?.time || "") ||
      endPeriod !== (originalEnd?.period || "PM");

    if (dirty && !window.confirm(
      "Discard unsaved template changes?"
    )) return;

    setError("");
    setNotice("");

    loadSlide(
      slides.find(row => row.id === id) ||
      emptySlide(id)
    );
  }

  async function saveSlide(event) {
    event.preventDefault();

    setError("");
    setNotice("");
    setBusy(true);

    let uploadedPath = null;
    let committed = false;

    try {
      const title = (form.title || "").trim();

      if (!title) {
        throw new Error("Enter an announcement heading.");
      }

      if (!file && !form.image_url) {
        throw new Error("Upload a template image.");
      }

      const ends_at = endToISO(
        endDate, endTime, endPeriod
      );

      const starts_at = new Date().toISOString();

      if (
        ends_at &&
        Date.parse(ends_at) <= Date.parse(starts_at)
      ) {
        throw new Error(
          "End date and time must be after the start."
        );
      }

      let image_url = form.image_url;

      if (file) {
        if (![
          "image/jpeg",
          "image/png",
          "image/webp"
        ].includes(file.type)) {
          throw new Error("Choose JPG, PNG or WebP.");
        }

        if (file.size > 10 * 1024 * 1024) {
          throw new Error("Image must be 10 MB or less.");
        }

        const optimized = await compressImage(file, {
          maxDimension: 1200,
          targetKB: 70,
          minDimension: 750,
          minQuality: 0.70,
          maxQuality: 0.88
        });

        const ext = optimized.name
          .split(".").pop().toLowerCase();

        uploadedPath =
          `offers/${crypto.randomUUID()}.${ext}`;

        const upload = await supabase.storage
          .from(OFFER_BUCKET)
          .upload(uploadedPath, optimized, {
            contentType: optimized.type,
            cacheControl: "31536000",
            upsert: false
          });

        if (upload.error) throw upload.error;

        image_url = supabase.storage
          .from(OFFER_BUCKET)
          .getPublicUrl(uploadedPath).data.publicUrl;
      }

      const payload = {
        id: slot,
        title,
        description: (form.description || "").trim(),
        image_url,
        is_active: Boolean(form.is_active),
        starts_at,
        ends_at,
        updated_at: new Date().toISOString()
      };

      const result = await supabase
        .from("offer_slides")
        .upsert(payload, { onConflict: "id" });

      if (result.error) throw result.error;

      committed = true;

      setSlides(current =>
        current.map(row =>
          row.id === slot ? payload : row
        )
      );

      loadSlide(payload);

      setNotice(
        `${SLOT_NAMES[slot - 1]} saved successfully.`
      );

    } catch (err) {
      if (uploadedPath && !committed) {
        await supabase.storage
          .from(OFFER_BUCKET)
          .remove([uploadedPath]);
      }

      setError(err.message || "Unable to save template.");

    } finally {
      setBusy(false);
    }
  }

  async function removeSlide() {
    if (!window.confirm(
      `Remove ${SLOT_NAMES[slot - 1]} from the announcement?`
    )) return;

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const payload = {
        ...emptySlide(slot),
        updated_at: new Date().toISOString()
      };

      const result = await supabase
        .from("offer_slides")
        .upsert(payload, { onConflict: "id" });

      if (result.error) throw result.error;

      setSlides(current =>
        current.map(row =>
          row.id === slot ? payload : row
        )
      );

      loadSlide(payload);
      setNotice("Template removed successfully.");

    } catch (err) {
      setError(err.message || "Unable to remove template.");
    } finally {
      setBusy(false);
    }
  }

  async function saveSettings(event) {
    event.preventDefault();

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const result = await supabase
        .from("offer_showcase")
        .update({
          product_refs: refs,
          slide_interval_seconds: Math.min(
            15, Math.max(2, Number(duration) || 5)
          ),
          updated_at: new Date().toISOString()
        })
        .eq("id", 1)
        .select("id")
        .single();

      if (result.error) throw result.error;

      setNotice("Shared settings saved successfully.");

    } catch (err) {
      setError(err.message || "Unable to save settings.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="mbg-admin-offer">
      Loading offer manager…
    </div>;
  }

  if (loadFailed) {
    return <div className="mbg-admin-offer">
      <div className="mbg-admin-offer__alert">
        {error}
      </div>
      <button onClick={() => window.location.reload()}>
        Retry
      </button>
    </div>;
  }

  return (
    <div className="mbg-admin-offer">

      <header>
        <span className="mbg-admin-offer__label">
          MR BLACK GUPPY · PROMOTIONS
        </span>
        <h1>Offers &amp; Notifications</h1>
        <p>Manage offers and featured products. All times are India Standard Time (IST).</p>
      </header>

      {error && (
        <div className="mbg-admin-offer__alert" role="alert">
          {error}
        </div>
      )}

      {notice && (
        <div className="mbg-admin-offer__notice" role="status">
          {notice}
        </div>
      )}

      <form id="mbg-offer-form" onSubmit={saveSlide}>
        <fieldset disabled={busy} className="mbg-form-fieldset">
          <section className="mbg-admin-offer__panel">
            <h2>Add a photo to the Offers page</h2>


            <label>Display position *</label>

            <select
              value={slot}
              onChange={e => selectSlide(Number(e.target.value))}
            >
              {SLOT_NAMES.map((name, index) => (
                <option key={index} value={index + 1}>
                  {String(index + 1).padStart(2, "0")} — {name}
                </option>
              ))}
            </select>

            <label>Quick templates (optional)</label>

            <div className="mbg-quick-templates">
              {QUICK_TEMPLATES.map(template => (
                <button
                  key={template.name}
                  type="button"
                  className={
                    activeTemplate === template.name
                      ? "is-selected" : ""
                  }
                  onClick={() => {
                    setActiveTemplate(template.name);
                    setForm(current => ({
                      ...current,
                      title: template.title,
                      description: template.description
                    }));
                  }}
                >
                  {template.name}
                </button>
              ))}
            </div>

            <small>
              Templates prefill the heading and description.
              You can edit everything before publishing.
            </small>

            <label>Announcement heading *</label>

            <input
              required
              maxLength={120}
              value={form.title || ""}
              onChange={e => change("title", e.target.value)}
              placeholder="Enter announcement heading"
            />

            <label>Optional description</label>

            <textarea
              rows={3}
              maxLength={600}
              value={form.description || ""}
              onChange={e =>
                change("description", e.target.value)
              }
              placeholder="Enter announcement details"
            />

            <h3 className="mbg-section-subtitle">
              Publishing schedule
            </h3>

            <div className="mbg-admin-offer__dates">
              <div>
                <label>Start date · Automatic (IST)</label>

                <input
                  readOnly
                  value={istParts(now)?.date || ""}
                />

                <label>Start time · Automatic (IST)</label>

                <input
                  readOnly
                  value={`${istParts(now)?.time || ""} ${istParts(now)?.period || ""}`}
                />

                <small>Recorded automatically on save.</small>
              </div>

              <div>
                <label>End date · Optional</label>

                <input type="text"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="DD-MM-YYYY"
                  value={endDate}
                  onChange={e =>
                    setEndDate(formatDateInput(e.target.value))
                  }
                />

                <label>End time · Optional</label>

                <div className="mbg-admin-offer__time">
                  <input type="text"
                    inputMode="numeric"
                    maxLength={5}
                    placeholder="HH:MM"
                    value={endTime}
                    onChange={e =>
                      setEndTime(formatTimeInput(e.target.value))
                    }
                  />

                  <select
                    aria-label="AM or PM"
                    value={endPeriod}
                    onChange={e => setEndPeriod(e.target.value)}
                  >
                    <option value="AM">AM</option>
                    <option value="PM">PM</option>
                  </select>
                </div>

                <small>Leave both blank for no expiry.</small>
              </div>
            </div>

            <h3 className="mbg-section-subtitle">
              Template image
            </h3>


            {form.image_url && !file && (
              <img
                src={imageUrl(form.image_url, OFFER_BUCKET)}
                alt="Current offer thumbnail"
                style={{
                  width: 180,
                  maxHeight: 130,
                  objectFit: "contain",
                  borderRadius: 8,
                  marginBottom: 12
                }}
              />
            )}

            <div className="mbg-template-upload">
              <label className="mbg-upload-button">
                {form.image_url ? "Replace image" : "Upload image"}

                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={e => {
                    const chosen = e.target.files?.[0];
                    if (chosen) setFile(chosen);
                    e.target.value = "";
                  }}
                />
              </label>

              <small>
                JPG, PNG or WebP · Recommended 1600 × 900 px
              </small>

              {file && (
                <small>Selected: {file.name}</small>
              )}
            </div>

            <label className="mbg-admin-offer__check">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={e =>
                  change("is_active", e.target.checked)
                }
              />
              Publish this slide
            </label>

            <div className="mbg-save-bar">
              {form.image_url && (
                <button
                  type="button"
                  className="mbg-remove-button"
                  onClick={removeSlide}
                >
                  Remove template
                </button>
              )}

              <button
                className="mbg-admin-offer__save"
                type="submit"
                disabled={busy}
              >
                {busy
                  ? "Please wait…"
                  : `Save ${SLOT_NAMES[slot - 1]}`}
              </button>
            </div>
          </section>
        </fieldset>
      </form>


      <section className="mbg-admin-offer__panel">
        <h2>
          Offer history ({slides.filter(row => row.image_url).length})
        </h2>

        {slides.filter(row => row.image_url).length === 0 && (
          <p>No offers yet. Create your first offer above.</p>
        )}

        {slides.filter(row => row.image_url).map(row => {
          const start = istParts(row.starts_at);
          const end = istParts(row.ends_at);

          const status = !row.is_active
            ? "Disabled"
            : row.ends_at && Date.parse(row.ends_at) <= now
              ? "Expired"
              : row.starts_at && Date.parse(row.starts_at) > now
                ? "Scheduled"
                : "Live";

          return (
            <div className="mbg-offer-history" key={row.id}>
              <img
                src={imageUrl(row.image_url, OFFER_BUCKET)}
                alt={row.title}
              />

              <div className="mbg-history-details">
                <strong>{row.title}</strong>

                <small>
                  Position: {SLOT_NAMES[row.id - 1]}
                </small>

                <small>
                  {start
                    ? `${start.date} ${start.time} ${start.period}`
                    : "Not started"}
                  {" → "}
                  {end
                    ? `${end.date} ${end.time} ${end.period}`
                    : "No expiry"}
                  {" IST"}
                </small>

                <strong style={{
                  color: status === "Live"
                    ? "#167447" : "#7a5a1a"
                }}>
                  {status}
                </strong>
              </div>

              <button
                type="button"
                disabled={busy}
                className="mbg-history-edit"
                onClick={() => {
                  selectSlide(row.id);
                  document.getElementById("mbg-offer-form")
                    ?.scrollIntoView({
                      behavior: "smooth",
                      block: "start"
                    });
                }}
              >
                Edit
              </button>
            </div>
          );
        })}
      </section>

      <form onSubmit={saveSettings}>
        <fieldset disabled={busy} className="mbg-form-fieldset">
          <section className="mbg-admin-offer__panel">
            <h2>Featured products</h2>

            <p>Select products to display with announcements.</p>

            <div className="mbg-admin-offer__filters">
              <input
                aria-label="Search products"
                placeholder="Search catalogue products…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />

              <select
                aria-label="Product category"
                value={type}
                onChange={e => setType(e.target.value)}
              >
                <option value="all">All products</option>
                <option value="fish">Collection (fish)</option>
                <option value="plants">Plants & Accessories</option>
              </select>
            </div>

            <div className="mbg-admin-offer__list">
              {filtered.map(item => (
                <label
                  key={chosenKey(item.type, item.id)}
                  className={`mbg-admin-offer__item ${
                    selected.has(chosenKey(item.type, item.id))
                      ? "is-selected" : ""
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selected.has(
                      chosenKey(item.type, item.id)
                    )}
                    onChange={() => toggle(item)}
                  />

                  <span className="mbg-admin-offer__thumb">
                    {item.image_url ? (
                      <img
                        src={imageUrl(item.image_url)}
                        alt=""
                        loading="lazy"
                      />
                    ) : "—"}
                  </span>

                  <span>
                    <b>{item.name}</b>
                    <small>
                      {item.type === "fish"
                        ? "Collection"
                        : "Plants & Accessories"}
                      {" · "}{money(item.price)}
                    </small>
                  </span>
                </label>
              ))}

              {!filtered.length && <p>No matching products.</p>}
            </div>

            <div className="mbg-admin-offer__selected">
              <strong>Selected products ({refs.length})</strong>

              {selectedRows.map(item => (
                <button
                  type="button"
                  key={chosenKey(item.type, item.id)}
                  onClick={() => toggle(item)}
                  title="Remove product"
                >
                  {item.name} ×
                </button>
              ))}
            </div>

            <div className="mbg-slide-duration">
              <div>
                <strong>Slide duration</strong>
                <small>Shared by all announcement slides.</small>
              </div>

              <select
                aria-label="Slide duration"
                value={duration}
                onChange={e => setDuration(Number(e.target.value))}
              >
                {Array.from({ length: 14 }, (_, i) => i + 2)
                  .map(seconds => (
                    <option key={seconds} value={seconds}>
                      {seconds} seconds
                    </option>
                  ))}
              </select>
            </div>

            <div className="mbg-save-bar">
              <button
                type="submit"
                className="mbg-admin-offer__save"
                disabled={busy}
              >
                {busy ? "Please wait…" : "Save featured products"}
              </button>
            </div>
          </section>
        </fieldset>
      </form>

    </div>
  );
}

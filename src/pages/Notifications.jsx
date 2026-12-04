import { useEffect, useMemo, useState } from "react";
import { Sparkles, Fish, Leaf, ShoppingCart } from "lucide-react";
import { supabase } from "../lib/supabase";
import { imageUrl, money, chosenKey, OFFER_BUCKET, isLive } from "../lib/offerShowcase";
import "./notifications.css";

const EMPTY = { is_active: false, title: "", description: "", image_url: "", product_refs: [] };

export default function Notifications() {
  const [offer, setOffer] = useState(EMPTY);
  const [offerSlides, setOfferSlides] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [clock, setClock] = useState(Date.now());
  const [cartItems, setCartItems] = useState(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem("Mr Black-Guppy-cart") || "[]"
      );
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const onCartUpdated = (event) => {
      if (Array.isArray(event.detail)) {
        setCartItems(event.detail);
      } else {
        try {
          const saved = JSON.parse(
            localStorage.getItem("Mr Black-Guppy-cart") || "[]"
          );
          setCartItems(Array.isArray(saved) ? saved : []);
        } catch {
          setCartItems([]);
        }
      }
    };

    const onStorage = (event) => {
      if (event.key === "Mr Black-Guppy-cart") {
        onCartUpdated({});
      }
    };

    window.addEventListener("cartUpdated", onCartUpdated);
    window.addEventListener("storage", onStorage);

    return () => {
      window.removeEventListener("cartUpdated", onCartUpdated);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    if (!supabase) { setError("Offers are temporarily unavailable."); setLoading(false); return; }
    let active = true;
    const load = async () => {
      const [slideResult, settingsResult] = await Promise.all([
        supabase.from("offer_slides")
          .select("id,title,description,image_url,is_active,starts_at,ends_at")
          .order("id"),
        supabase.rpc("get_offer_settings")
      ]);

      const loadError = slideResult.error || settingsResult.error;
      const data = settingsResult.data?.[0] || EMPTY;
      if (!active) return;
      if (loadError) { setError("Offers are temporarily unavailable."); setLoading(false); return; }
      const current = data || EMPTY;
      setOffer(current);
      setOfferSlides(slideResult.data || []);
      setClock(Date.now());
      const ids = Array.isArray(current.product_refs) ? current.product_refs : [];
      if (!ids.length) { setProducts([]); setLoading(false); setError(""); return; }
      const fetches = ["fish", "plants"].map(async type => {
        const requestedIds = ids.filter(ref => ref.type === type).map(ref => ref.id);
        if (!requestedIds.length) return [];
        const table = type === "fish" ? "fish_products" : "plant_accessory_products";
        const result = await supabase.from(table).select("id,name,price,discount_price,stock,image_url").in("id", requestedIds);
        if (result.error) throw result.error;
        return (result.data || []).map(item => ({ ...item, type }));
      });
      try {
        const rows = (await Promise.all(fetches)).flat();
        if (active) {
          const byKey = new Map(rows.map(item => [chosenKey(item.type, item.id), item]));
          setProducts(ids.map(ref => byKey.get(chosenKey(ref.type, ref.id))).filter(Boolean));
          setError("");
        }
      } catch (err) { if (active) setError("Unable to load related products."); }
      if (active) setLoading(false);
    };
    load();
    const refresh = window.setInterval(load, 60000);
    const ticker = window.setInterval(() => setClock(Date.now()), 1000);
    const onFocus = () => load();
    document.addEventListener("visibilitychange", onFocus);
    return () => { active = false; window.clearInterval(refresh); window.clearInterval(ticker); document.removeEventListener("visibilitychange", onFocus); };
  }, []);


  const addOfferToCart = (item) => {
    const key = "Mr Black-Guppy-cart";
    let cart = [];

    try {
      const saved = JSON.parse(localStorage.getItem(key) || "[]");
      if (Array.isArray(saved)) cart = saved;

      const existing = cart.find(
        product => String(product.id) === String(item.id)
      );

      const updated = existing
        ? cart.map(product =>
            String(product.id) === String(item.id)
              ? { ...product, quantity: (Number(product.quantity) || 1) + 1 }
              : product
          )
        : [...cart, { ...item, quantity: 1 }];

      localStorage.setItem(key, JSON.stringify(updated));
      setCartItems(updated);
      window.dispatchEvent(
        new CustomEvent("cartUpdated", { detail: updated })
      );
    } catch (error) {
      console.error("Unable to add to cart:", error);
      alert("Could not add this item to the cart.");
    }
  };

  const liveSlides = useMemo(() =>
    offerSlides.filter(row =>
      isLive(row) && imageUrl(row.image_url, OFFER_BUCKET)
    ), [offerSlides, clock]);

  const visible = liveSlides.length > 0;

  const slides = liveSlides.map(row =>
    imageUrl(row.image_url, OFFER_BUCKET)
  );

  const [slideIndex, setSlideIndex] = useState(0);

  const activeIndex = slides.length
    ? slideIndex % slides.length
    : 0;

  const activeSlide = liveSlides[activeIndex] || EMPTY;

  useEffect(() => {
    setSlideIndex(0);
  }, [liveSlides.length]);

  useEffect(() => {
    if (!visible || slides.length < 2) return;

    const seconds = Math.min(
      15,
      Math.max(2, Number(offer.slide_interval_seconds) || 5)
    );

    const timer = window.setInterval(() => {
      setSlideIndex(index => (index + 1) % slides.length);
    }, seconds * 1000);

    return () => window.clearInterval(timer);
  }, [visible, slides.length, offer.slide_interval_seconds]);

  const changeSlide = direction => {
    setSlideIndex(index =>
      (index + direction + slides.length) % slides.length
    );
  };
  return (
    <section className="mbg-offers" id="offers-section" aria-labelledby="mbg-offers-heading">
      <div className="mbg-offers__inner">
        <h2 id="mbg-offers-heading" className="mbg-offers__sr-only">Current offers</h2>
        {loading ? <div className="mbg-offers__state" role="status">Loading the latest offer…</div> : error ? <div className="mbg-offers__state" role="alert">{error}</div> : !visible ? <div className="mbg-offers__state"><Sparkles size={27}/><h3>Something special is coming</h3><p>Check back for our next announcement.</p></div> : <>
          <div className="mbg-offers__showcase">
            <article className="mbg-offers__feature">
              <div className="mbg-offers__image-wrap">
                <div className="mbg-offers__poster">
                  {slides.length > 0 ? (
                    <img
                      className="mbg-offers__banner"
                      src={slides[activeIndex]}
                      alt={activeSlide.title || "Mr Black Guppy announcement"}
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <div className="mbg-offers__no-image">
                      MR BLACK GUPPY
                    </div>
                  )}
                </div>
              </div>

              <div className="mbg-offers__feature-body">
                {slides.length > 1 && (
                  <div className="mbg-offers__slider-controls"
                       aria-label="Offer image slideshow">
                    <button
                      type="button"
                      onClick={() => changeSlide(-1)}
                      aria-label="Previous offer image"
                    >
                      &#8249;
                    </button>

                    <div className="mbg-offers__slider-dots">
                      {slides.map((_, index) => (
                        <button
                          key={index}
                          type="button"
                          className={index === activeIndex ? "active" : ""}
                          aria-label={`Show offer image ${index + 1}`}
                          aria-current={index === activeIndex ? "true" : undefined}
                          onClick={() => setSlideIndex(index)}
                        />
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => changeSlide(1)}
                      aria-label="Next offer image"
                    >
                      &#8250;
                    </button>
                  </div>
                )}
                <span className="mbg-offers__kicker">
                  EXCLUSIVE ANNOUNCEMENT
                </span>
                <h3>{activeSlide.title || "Special Announcement"}</h3>
                {activeSlide.description && <p>{activeSlide.description}</p>}
              </div>
            </article>

            {products.length > 0 && (
              <div className="mbg-offers__related">
                <div className="mbg-offers__related-title">
                  <span>HANDPICKED FOR THIS OFFER</span>
                  <h3>Offer Available Items</h3>
                </div>

                <div className="mbg-offers__grid">
                  {products.map((item) => {
                    const original = Number(item.price);
                    const discounted = Number(item.discount_price);

                    const hasDiscount =
                      item.discount_price != null &&
                      item.discount_price !== "" &&
                      Number.isFinite(original) &&
                      Number.isFinite(discounted) &&
                      original > 0 &&
                      discounted > 0 &&
                      discounted < original;

                    const discountPct = hasDiscount
                      ? Math.round((1 - discounted / original) * 100)
                      : 0;

                    const soldOut =
                      item.stock != null && Number(item.stock) <= 0;

                    const quantity =
                      Number(
                        cartItems.find(
                          (entry) =>
                            String(entry.id) === String(item.id)
                        )?.quantity
                      ) || 0;

                    return (
                      <article
                        key={chosenKey(item.type, item.id)}
                        className="mbg-offers__product"
                      >
                        <div className="mbg-offers__product-photo">
                          {item.image_url ? (
                            <img
                              src={imageUrl(item.image_url)}
                              alt={item.name || "Aquarium product"}
                              loading="lazy"
                              decoding="async"
                            />
                          ) : (
                            <span>
                              {item.type === "fish"
                                ? <Fish size={32} />
                                : <Leaf size={32} />}
                            </span>
                          )}
                        </div>

                        <div className="mbg-offers__product-copy">
                          <span className="mbg-offers__product-kind">
                            {item.type === "fish"
                              ? "AQUARIUM FISH"
                              : "PLANTS & ACCESSORIES"}
                          </span>

                          <h4>{item.name}</h4>

                          <div className="mbg-offers__purchase-row">
                            <div className="mbg-offers__price">
                              {hasDiscount && (
                                <span className="mbg-offers__discount">
                                  -{discountPct}%
                                </span>
                              )}

                              <strong>
                                {money(
                                  hasDiscount
                                    ? item.discount_price
                                    : item.price
                                )}
                              </strong>

                              {hasDiscount && (
                                <s>M.R.P. {money(item.price)}</s>
                              )}
                            </div>

                            <span
                              className={`mbg-offers__stock ${
                                soldOut
                                  ? "is-sold-out"
                                  : "is-available"
                              }`}
                            >
                              <span className="mbg-offers__stock-dot" />
                              {soldOut ? "SOLD OUT" : "AVAILABLE"}
                            </span>
                          </div>

                          <button
                            type="button"
                            className="mbg-offers__product-link"
                            disabled={soldOut}
                            onClick={() => addOfferToCart(item)}
                          >
                            <ShoppingCart size={16} />
                            {soldOut
                              ? "Sold Out"
                              : quantity > 0
                              ? `Added to Cart (${quantity})`
                              : "Add to Cart"}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </>}
      </div>
    </section>
  );
}

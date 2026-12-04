import { Fragment, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { cartKey, getProductVariants } from "../lib/cartVariant";
import "./plants&accessories.css";

/* =========================================================
   PLANTS & ACCESSORIES
   Supabase:
   - Table: plant_accessory_products
   - Table: plant_accessory_categories
   - Storage bucket: aquaa-bark-images
   ========================================================= */

/* =========================================================
   CATEGORIES FALLBACK LIST
   ========================================================= */


/* =========================================================
   HELPERS
   ========================================================= */
const normalize = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

/* =========================================================
   PRICE FORMATTER
   ========================================================= */
const formatPrice = (price) => {
  if (price === null || price === undefined || price === "") {
    return "";
  }
  const number = Number(price);
  if (Number.isNaN(number)) {
    return `₹${price}`;
  }
  return `₹${number.toLocaleString("en-IN")}`;
};

/* =========================================================
   IMAGE URL HELPER
   ========================================================= */
const getProductImageUrl = (imagePath) => {
  if (!imagePath) {
    return "";
  }
  let storagePath = String(imagePath).trim();
  if (!storagePath) {
    return "";
  }

  /* -------------------------------------------------------
     Already a complete URL
     ------------------------------------------------------- */
  if (
    storagePath.startsWith("http://") ||
    storagePath.startsWith("https://") ||
    storagePath.startsWith("data:image/")
  ) {
    return storagePath;
  }

  /* -------------------------------------------------------
     Remove leading slash
     ------------------------------------------------------- */
  storagePath = storagePath.replace(/^\/+/, "");

  /* -------------------------------------------------------
     Remove bucket name if database contains:
     products/plants/example.jpeg
     ------------------------------------------------------- */
  if (storagePath.startsWith("products/")) {
    storagePath = storagePath.slice("products/".length);
  }

  /* -------------------------------------------------------
     Generate public URL from Supabase Storage
     ------------------------------------------------------- */
  const { data } = supabase.storage
    .from("aquaa-bark-images")
    .getPublicUrl(storagePath);

  return data?.publicUrl || "";
};

/* =========================================================
   CATEGORY HELPER
   ========================================================= */
const getProductCategoryName = (product, categories) => {
  /* -------------------------------------------------------
     1. Try category_id
     ------------------------------------------------------- */
  if (
    product.category_id !== undefined &&
    product.category_id !== null &&
    product.category_id !== ""
  ) {
    const categoryById = categories.find(
      (category) => String(category.id) === String(product.category_id),
    );
    if (categoryById) {
      return categoryById.name;
    }
  }

  /* -------------------------------------------------------
     2. Try category text
     ------------------------------------------------------- */
  if (
    product.category !== undefined &&
    product.category !== null &&
    String(product.category).trim() !== ""
  ) {
    const productCategory = normalize(product.category);

    const matchingCategory = categories.find((categoryItem) => {
      const categoryName = normalize(categoryItem.name);
      const categorySlug = normalize(categoryItem.slug);

      return (
        categoryName === productCategory || categorySlug === productCategory
      );
    });

    if (matchingCategory) {
      return matchingCategory.name;
    }

    /*
      If the product already contains a category
      name that isn't currently in the categories
      table, keep the product's own category.
    */
    return String(product.category).trim();
  }

  /* -------------------------------------------------------
     3. No category
     ------------------------------------------------------- */
  return "Other";
};

/* =========================================================
   CART HELPER
   ========================================================= */
const CART_STORAGE_KEY = "Mr Black-Guppy-cart";

const getSavedCart = () => {
  try {
    const savedCart = localStorage.getItem(CART_STORAGE_KEY);
    const parsedCart = savedCart ? JSON.parse(savedCart) : [];

    return Array.isArray(parsedCart) ? parsedCart : [];
  } catch (error) {
    console.error("Unable to read cart:", error);
    return [];
  }
};

/* =========================================================
   COMPONENT
   ========================================================= */
export default function PlantsAndAccessories() {
  const [fish, setFish] = useState([]);
  const [categories, setCategories] = useState([]);
  const [activeCategory, setActiveCategory] = useState("All");
  const [search, setSearch] = useState("");

  const [visibleCount, setVisibleCount] = useState(12);

  useEffect(() => {
    setVisibleCount(12);
  }, [activeCategory, search]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cart, setCart] = useState(getSavedCart);
  const [addedItems, setAddedItems] = useState([]);
  const [selectedVariants, setSelectedVariants] = useState({});

  /* =======================================================
     ADD PRODUCT TO CART
     ======================================================= */
  const addToCart = (item) => {
    try {
      const currentCart = getSavedCart();
      const existingItem = currentCart.find(
        (cartItem) => cartKey(cartItem) === cartKey(item),
      );

      let updatedCart;

      if (existingItem) {
        updatedCart = currentCart.map((cartItem) =>
          cartKey(cartItem) === cartKey(item)
            ? {
                ...cartItem,
                quantity: (Number(cartItem.quantity) || 1) + 1,
              }
            : cartItem,
        );
      } else {
        updatedCart = [
          ...currentCart,
          {
            ...item,
            quantity: 1,
          },
        ];
      }

      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(updatedCart));

      setCart(updatedCart);
      setAddedItems((current) => [
        ...current.filter((id) => String(id) !== cartKey(item)),
        cartKey(item),
      ]);

      /* Notify other cart components on this page */
      window.dispatchEvent(
        new CustomEvent("cartUpdated", {
          detail: updatedCart,
        }),
      );

      console.log("Product added to cart:", item.name);
    } catch (cartError) {
      console.error("Unable to add product to cart:", cartError);
      window.alert("Unable to add this product to the cart. Please try again.");
    }
  };

  /* =======================================================
     SYNC CART CHANGES
     ======================================================= */
  useEffect(() => {
    const syncCart = (event) => {
      if (event.detail && Array.isArray(event.detail)) {
        setCart(event.detail);
      } else {
        setCart(getSavedCart());
      }
    };

    const syncStorage = (event) => {
      if (event.key === CART_STORAGE_KEY) {
        setCart(getSavedCart());
      }
    };

    window.addEventListener("cartUpdated", syncCart);
    window.addEventListener("storage", syncStorage);

    return () => {
      window.removeEventListener("cartUpdated", syncCart);
      window.removeEventListener("storage", syncStorage);
    };
  }, []);

  /* =======================================================
     LOAD PRODUCTS + CATEGORIES
     ======================================================= */
  useEffect(() => {
    let active = true;

    const loadCollection = async () => {
      setLoading(true);
      setError("");

      try {
        const [productsResult, categoriesResult] = await Promise.all([
          /* -----------------------------------------------
             PRODUCTS
             ----------------------------------------------- */
          supabase
            .from("plant_accessory_products")
            .select("*")
            .order("created_at", {
              ascending: false,
            }),

          /* -----------------------------------------------
             CATEGORIES
             ----------------------------------------------- */
          supabase
            .from("plant_accessory_categories")
            .select("*")
            .order("name", {
              ascending: true,
            }),
        ]);

        if (!active) {
          return;
        }

        /* =================================================
           PRODUCTS
           ================================================= */
        if (productsResult.error) {
          console.error(
            "Supabase products error:",
            productsResult.error.message || productsResult.error,
          );
          setFish([]);
          setError("Unable to load aquarium products.");
        } else {
          setFish(productsResult.data || []);
        }

        /* =================================================
           CATEGORIES
           ================================================= */
        if (categoriesResult.error) {
          console.error(
            "Supabase categories error:",
            categoriesResult.error.message || categoriesResult.error,
          );

          setCategories([]);
        } else {
          console.log("Categories loaded:", categoriesResult.data);

          setCategories(categoriesResult.data || []);
        }

        /* =================================================
           BOTH FAILED
           ================================================= */
        if (productsResult.error && categoriesResult.error) {
          setError("Unable to load the aquarium collection.");
        }
      } catch (loadError) {
        console.error("Collection loading error:", loadError);

        if (active) {
          setFish([]);
          setCategories([]);
          setError("Unable to load the aquarium collection.");
        }
      }

      if (active) {
        setLoading(false);
      }
    };

    loadCollection();

    /* =====================================================
       REALTIME SUBSCRIPTION (SINGLE CHANNEL)
       ===================================================== */
    const channelName = `plant-accessory-live-${Date.now()}`;
    const realtimeChannel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "plant_accessory_products",
        },
        (payload) => {
          if (!active) {
            return;
          }

          console.log("Products realtime update:", payload);

          /* ---------------------------------------------
             INSERT
             --------------------------------------------- */
          if (payload.eventType === "INSERT") {
            setFish((current) => {
              const exists = current.some(
                (item) => String(item.id) === String(payload.new.id),
              );

              if (exists) {
                return current;
              }

              return [payload.new, ...current];
            });

            return;
          }

          /* ---------------------------------------------
             UPDATE
             --------------------------------------------- */
          if (payload.eventType === "UPDATE") {
            setFish((current) => {
              const exists = current.some(
                (item) => String(item.id) === String(payload.new.id),
              );

              if (!exists) {
                return [payload.new, ...current];
              }

              return current.map((item) =>
                String(item.id) === String(payload.new.id) ? payload.new : item,
              );
            });

            return;
          }

          /* ---------------------------------------------
             DELETE
             --------------------------------------------- */
          if (payload.eventType === "DELETE") {
            setFish((current) =>
              current.filter(
                (item) => String(item.id) !== String(payload.old.id),
              ),
            );
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "plant_accessory_categories",
        },
        async () => {
          if (!active) {
            return;
          }

          const result = await supabase
            .from("plant_accessory_categories")
            .select("*")
            .order("name", {
              ascending: true,
            });

          if (!active) {
            return;
          }

          if (!result.error) {
            setCategories(result.data || []);
          }
        },
      )
      .subscribe((status, err) => {
        if (status === "CHANNEL_ERROR" || err) {
          console.error(
            "Realtime subscription error for plants & accessories:",
            err || status,
          );
        }
      });

    /* =====================================================
       CLEANUP
       ===================================================== */
    return () => {
      active = false;
      supabase.removeChannel(realtimeChannel);
    };
  }, []);

  /* =======================================================
     DYNAMIC CATEGORY LIST FOR FILTERS
     Always includes "All", plus whatever categories exist
     in plant_accessory_categories or in loaded products
     ======================================================= */
  const categoryFilterList = useMemo(() => {
    const names = categories
      .map(category => String(category.name || "").trim())
      .filter(Boolean);

    return ["All", ...Array.from(new Set(names))];
  }, [categories]);

  /* =======================================================
     CATEGORY LOOKUP
     ======================================================= */
  useEffect(() => {
    if (
      !loading &&
      activeCategory !== "All" &&
      !categoryFilterList.includes(activeCategory)
    ) {
      setActiveCategory("All");
    }
  }, [categoryFilterList, activeCategory, loading]);

  const categoryMap = useMemo(() => {
    const map = new Map();

    categories.forEach((category) => {
      map.set(String(category.id), category);
    });

    return map;
  }, [categories]);

  /* =======================================================
     ADD CATEGORY INFORMATION TO PRODUCTS
     ======================================================= */
  const fishWithCategories = useMemo(() => {
    return fish.map((item) => {
      let category = null;

      /* -----------------------------------------------
           Try category_id first
           ----------------------------------------------- */
      if (
        item.category_id !== undefined &&
        item.category_id !== null &&
        item.category_id !== ""
      ) {
        category = categoryMap.get(String(item.category_id));
      }

      /* -----------------------------------------------
           Try product.category
           ----------------------------------------------- */
      if (!category) {
        const productCategory = getProductCategoryName(item, categories);

        category = categories.find(
          (categoryItem) =>
            normalize(categoryItem.name) === normalize(productCategory) ||
            normalize(categoryItem.slug) === normalize(productCategory),
        );
      }

      const categoryName =
        category?.name || getProductCategoryName(item, categories);

      const categorySlug = category?.slug || normalize(categoryName);

      return {
        ...item,
        categoryName: categoryName || "Other",
        categorySlug: categorySlug || "other",
      };
    });
  }, [fish, categories, categoryMap]);

  /* =======================================================
     FILTER + SEARCH
     ======================================================= */
  const filteredFish = useMemo(() => {
    const query = normalize(search);
    const selectedCategory = normalize(activeCategory);

    const matching = fishWithCategories.filter((item) => {
      const name = normalize(item.name);
      const categoryName = normalize(item.categoryName);
      const categorySlug = normalize(item.categorySlug);
      const description = normalize(item.description);
      const category = normalize(item.category);
      const price = normalize(item.price);

      /* ---------------------------------------------
             CATEGORY MATCH
             --------------------------------------------- */
      const matchesCategory =
        activeCategory === "All"
          ? true
          : categoryName === selectedCategory ||
            categorySlug === selectedCategory ||
            category === selectedCategory;

      /* ---------------------------------------------
             SEARCH MATCH
             --------------------------------------------- */
      const matchesSearch =
        query.length === 0 ||
        name.includes(query) ||
        categoryName.includes(query) ||
        categorySlug.includes(query) ||
        category.includes(query) ||
        description.includes(query) ||
        price.includes(query);

      return matchesCategory && matchesSearch;
    });

    const categoryRank = new Map(
      categories.map((category, index) => [
        normalize(category.name),
        index
      ])
    );

    const effectivePrice = item => {
      const price = Number(item.price);
      const discount = Number(item.discount_price);

      if (
        item.price == null ||
        item.price === "" ||
        !Number.isFinite(price) ||
        price < 0
      ) {
        return Infinity;
      }

      if (
        item.discount_price != null &&
        item.discount_price !== "" &&
        Number.isFinite(discount) &&
        discount > 0 &&
        discount < price
      ) {
        return discount;
      }

      return price;
    };

    return matching.sort((a, b) => {
      const rankA =
        categoryRank.get(normalize(a.categoryName)) ?? Infinity;
      const rankB =
        categoryRank.get(normalize(b.categoryName)) ?? Infinity;

      if (rankA !== rankB) return rankA - rankB;

      const categoryCompare = String(a.categoryName || "")
        .localeCompare(String(b.categoryName || ""));

      if (categoryCompare !== 0) return categoryCompare;

      const priceA = effectivePrice(a);
      const priceB = effectivePrice(b);

      if (priceA !== priceB) return priceA < priceB ? -1 : 1;

      return String(a.name || "")
        .localeCompare(String(b.name || ""));
    });
  }, [fishWithCategories, activeCategory, search, categories]);

  /* =======================================================
     DEBUG
     ======================================================= */
  useEffect(() => {
    console.log("Plants & Accessories state:", {
      totalProducts: fish.length,
      totalCategories: categories.length,
      activeCategory,
      search,
      filteredProducts: filteredFish.length,
      cartItems: cart.length,
    });
  }, [
    fish.length,
    categories.length,
    activeCategory,
    search,
    filteredFish.length,
    cart.length,
  ]);

  /* =======================================================
     RENDER
     ======================================================= */
  return (
    <section id="collection" className="collection-page">
      {/* ==================================================
          PREMIUM BACKGROUND
          ================================================== */}
      <div className="collection-background" aria-hidden="true" />

      <div className="collection-overlay" aria-hidden="true" />

      {/* ==================================================
    CONTENT
    ================================================== */}
      <div className="collection-content">
        <div style={{ textAlign: "center", marginBottom: "30px" }}>
          <h1
            style={{
              fontFamily: "Playfair Display, Georgia, serif",
              fontSize: "clamp(32px, 4vw, 48px)",
              fontWeight: 400,
              color: "#ffffff",
              WebkitTextFillColor: "#ffffff",
              margin: "0 0 10px",
            }}
          >
            Plants &amp; Accessories
          </h1>

          <p style={{ color: "#a9b4ac", fontSize: "14px", margin: 0 }}>
            Live aquatic plants, aquarium accessories, fish food, and live
            cultures.
          </p>
        </div>

        {/* =================================================
            SEARCH
            ================================================= */}
        <div className="collection-search-wrapper">
          <div className="collection-search">
            <span className="collection-search-icon" aria-hidden="true">
              ⌕
            </span>

            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
              onInput={(event) => setSearch(event.currentTarget.value)}
              placeholder="Search products or category..."
              aria-label="Search products or category"
              autoComplete="off"
            />

            {search && (
              <button
                type="button"
                className="collection-search-clear"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </div>
        </div>

        {/* =================================================
            CATEGORY FILTERS
            ================================================= */}
        <nav className="collection-categories" aria-label="Product categories">
          <div className="collection-category-list">
            {categoryFilterList.map((category) => (
              <button
                key={category}
                type="button"
                className={
                  activeCategory === category
                    ? "collection-category active"
                    : "collection-category"
                }
                onClick={() => setActiveCategory(category)}
              >
                {category}
              </button>
            ))}
          </div>
        </nav>

        {/* =================================================
            RESULTS
            ================================================= */}
        <div className="collection-results">
          {/* =================================================
              LOADING
              ================================================= */}
          {loading && (
            <div className="collection-state">
              <div className="collection-loader" />
              <p>Loading products...</p>
            </div>
          )}

          {/* =================================================
              ERROR
              ================================================= */}
          {!loading && error && (
            <div className="collection-state collection-error">
              <p>{error}</p>

              <button type="button" onClick={() => window.location.reload()}>
                Try Again
              </button>
            </div>
          )}

          {/* =================================================
              EMPTY
              ================================================= */}
          {!loading && !error && filteredFish.length === 0 && (
            <div className="collection-state">
              <div className="collection-empty-icon">◌</div>

              <p>
                {search
                  ? `No products found for "${search}".`
                  : activeCategory !== "All"
                    ? `No products available in ${activeCategory}.`
                    : "No products found."}
              </p>
            </div>
          )}

          {/* =================================================
              PRODUCT GRID
              ================================================= */}
          {!loading && !error && filteredFish.length > 0 && (
            <div className="collection-grid">
              {filteredFish.slice(0, visibleCount).map((item, index, visibleItems) => {
                const previous = visibleItems[index - 1];
                const newCategory =
                  index === 0 ||
                  normalize(previous?.categoryName) !==
                    normalize(item.categoryName);
                const imageUrl = getProductImageUrl(item.image_url);

                const variants = getProductVariants(item);

                const selectedVariant =
                  variants.find(
                    variant =>
                      variant.label ===
                      selectedVariants[String(item.id)]
                  ) || variants[0] || null;

                const variantItem = {
                  ...item,
                  variant_label: selectedVariant?.label || "",
                  price: selectedVariant
                    ? selectedVariant.price
                    : item.price,
                  discount_price: selectedVariant
                    ? selectedVariant.discount_price
                    : item.discount_price,
                };

                const cartItem = cart.find(
                  cartProduct =>
                    cartKey(cartProduct) === cartKey(variantItem)
                );

                const isAdded =
                  Boolean(cartItem) ||
                  addedItems.some(
                    id => String(id) === cartKey(variantItem)
                  );

                // Use the discount only when it is a valid amount below the original price.
                const originalPrice = Number(variantItem.price);
                const discountPrice = Number(variantItem.discount_price);
                const hasDiscount =
                  variantItem.discount_price !== null &&
                  variantItem.discount_price !== undefined &&
                  variantItem.discount_price !== "" &&
                  Number.isFinite(originalPrice) &&
                  Number.isFinite(discountPrice) &&
                  originalPrice > 0 &&
                  discountPrice > 0 &&
                  discountPrice < originalPrice;
                const discountPercentage = hasDiscount
                  ? Math.round(((originalPrice - discountPrice) / originalPrice) * 100)
                  : 0;

                return (
                  <Fragment key={item.id}>
                    {newCategory && (
                      <h2 className="collection-category-heading">
                        {item.categoryName || "Other"}
                      </h2>
                    )}
                    <article className="collection-card">
                    {/* =====================================
                          IMAGE
                          ===================================== */}
                    <div className="collection-card-image-wrapper">
                      {imageUrl ? (
                        <img
                          src={imageUrl}
                          alt={item.name || "Aquarium product"}
                          className="collection-card-image"
                          loading="lazy"
                          decoding="async"
                          onError={(event) => {
                            console.error("FAILED TO LOAD PRODUCT IMAGE:", {
                              product: item.name,
                              databaseValue: item.image_url,
                              generatedUrl: event.currentTarget.src,
                            });

                            event.currentTarget.style.display = "none";
                          }}
                        />
                      ) : (
                        <div className="collection-card-no-image">
                          <span>No Image</span>
                        </div>
                      )}
                    </div>

                    {/* =====================================
                          DETAILS
                          ===================================== */}
                    <div className="collection-card-content">
                      {/* CATEGORY */}
                      {item.categoryName && (
                        <p className="collection-card-category">
                          {item.categoryName}
                        </p>
                      )}

                      {/* PRODUCT NAME */}
                      <h2>{item.name || "Unnamed Product"}</h2>

                      {/* DESCRIPTION */}
                      {item.description && (
                        <p className="collection-card-description">
                          {item.description}
                        </p>
                      )}

                      {/* SIZE */}
                      {item.size && (
                        <div className="collection-card-meta">
                          <span>{item.size}</span>
                        </div>
                      )}

                      {/* SIZE / WATTS SELECTOR */}
                        {variants.length > 0 && (
                          <div className="plant-variant-selector">
                            <label className="plant-variant-label">
                              Select Size / Watts
                            </label>

                            <div className="plant-variant-buttons">
                              {variants.map(variant => {
                                const isActive =
                                  selectedVariant?.label === variant.label;

                                return (
                                  <button
                                    key={variant.label}
                                    type="button"
                                    aria-pressed={isActive}
                                    className={`plant-variant-chip ${isActive ? "active" : ""}`}
                                    onClick={() =>
                                      setSelectedVariants(previous => ({
                                        ...previous,
                                        [String(item.id)]: variant.label,
                                      }))
                                    }
                                  >
                                    {variant.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* PRICE + STOCK */}
                      <div className="collection-card-bottom">
                        {hasDiscount ? (
                          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                            <span style={{ background: "#dc2626", color: "#ffffff", padding: "3px 7px", borderRadius: "5px", fontSize: "12px", fontWeight: 700 }}>
                              -{discountPercentage}%
                            </span>
                            <span className="collection-card-price">
                              {formatPrice(discountPrice)}
                            </span>
                            <span style={{ color: "#888888", textDecoration: "line-through", fontSize: "13px" }}>
                              M.R.P. {formatPrice(originalPrice)}
                            </span>
                          </div>
                        ) : (
                          variantItem.price !== null &&
                          variantItem.price !== undefined &&
                          variantItem.price !== "" && (
                            <span className="collection-card-price">
                              {formatPrice(variantItem.price)}
                            </span>
                          )
                        )}

                        {item.stock !== null && item.stock !== undefined && (
                          <span
                            className={`collection-card-stock ${
                              Number(item.stock) > 0 ? "available" : "sold-out"
                            }`}
                          >
                            <span className="stock-dot" />

                            {Number(item.stock) > 0 ? "Available" : "Sold Out"}
                          </span>
                        )}
                      </div>

                      {/* =================================
                            ADD TO CART
                            ================================= */}
                      <button
                        type="button"
                        className="collection-whatsapp-button"
                        onClick={() => addToCart(variantItem)}
                        disabled={
                          item.stock !== null &&
                          item.stock !== undefined &&
                          Number(item.stock) <= 0
                        }
                        aria-label={`Add ${
                          item.name || "this product"
                        } to cart`}
                      >
                        <span
                          className="collection-whatsapp-icon"
                          aria-hidden="true"
                        >
                          🛒
                        </span>

                        <span>
                          {item.stock !== null &&
                          item.stock !== undefined &&
                          Number(item.stock) <= 0
                            ? "Sold Out"
                            : isAdded
                              ? `Added to Cart${
                                  cartItem?.quantity > 1
                                    ? ` (${cartItem.quantity})`
                                    : ""
                                }`
                              : "Add to Cart"}
                        </span>
                      </button>
                    </div>
                  </article>
                  </Fragment>
                );
              })}

              {filteredFish.length > visibleCount && (
                <button
                  type="button"
                  onClick={() => setVisibleCount((count) => count + 12)}
                  style={{
                    gridColumn: "1 / -1",
                    justifySelf: "center",
                    margin: "28px auto 18px",
                    padding: "13px 32px",
                    borderRadius: "999px",
                    border: "1px solid #c8a66c",
                    background: "#143b35",
                    color: "#f4dfb8",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  See More ({Math.min(12, filteredFish.length - visibleCount)})
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function cartKey(item) {
  const id = String(item.id);
  const variant = String(item.variant_label || "").trim();
  return variant ? `${id}::${variant}` : id;
}

export function getProductVariants(product) {
  if (!Array.isArray(product.variants)) return [];

  return product.variants
    .filter(v =>
      v &&
      typeof v.label === "string" &&
      v.label.trim() &&
      v.price !== "" &&
      v.price != null &&
      Number.isFinite(Number(v.price)) &&
      Number(v.price) >= 0
    )
    .map(v => ({
      label: v.label.trim(),
      price: Number(v.price),
      discount_price:
        v.discount_price === "" ||
        v.discount_price == null
          ? null
          : Number(v.discount_price),
    }))
    .sort((a, b) => a.price - b.price);
}

import fs from "fs";
import path from "path";
import Product from "../models/Product.js"; // your existing model

export async function importERPFile() {
  const folderPath = path.join(process.cwd(), "data", "erp_imports");

  // Get all JSON files
  const files = fs
    .readdirSync(folderPath)
    .filter(f => f.endsWith(".json"));

  if (files.length === 0) {
    console.log("📂 No ERP import files found.");
    return;
  }

  // Pick the latest file
  const latest = files.sort().reverse()[0];
  const filePath = path.join(folderPath, latest);

  console.log("📥 Importing ERP file:", latest);

  // Read file
  let raw;
  try {
    raw = fs.readFileSync(filePath, "utf-8");
  } catch (err) {
    console.error("❌ Failed to read ERP file:", err.message);
    return;
  }

  // Parse JSON
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    console.error("❌ Invalid JSON in ERP file:", err.message);
    return;
  }

  // Ensure products is an array
  const products = Array.isArray(data)
    ? data
    : Array.isArray(data.products)
    ? data.products
    : null;

  if (!products) {
    console.error("❌ No products array found in ERP file:", data);
    return;
  }

  // Process products
  for (const p of products) {
    if (!p.productId || !p.name || p.price == null) {
      console.log("⚠ Skipping invalid product:", p);
      continue;
    }

    try {
      await Product.findOneAndUpdate(
        { productId: p.productId },
        {
          name: p.name,
          description: p.description || "",
          price: p.price,
          stock: p.stock ?? 0
        },
        { upsert: true }
      );
    } catch (err) {
      console.error("❌ Failed to upsert product:", p, err.message);
    }
  }

  console.log("✅ ERP file import completed successfully.");
}

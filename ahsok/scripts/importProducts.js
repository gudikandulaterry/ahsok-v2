// scripts/importProducts.js
import mongoose from "mongoose";
import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import { Product } from "../models/Product.js";

dotenv.config({ path: path.resolve("database.env") });

async function importProducts() {
  try {
    await mongoose.connect(process.env.MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    const dataPath = path.resolve("data/products.json");
    const products = JSON.parse(fs.readFileSync(dataPath, "utf-8"));

    // Remove all existing products
    await Product.deleteMany({});

    // Insert products, mapping id and rating
    const docs = products.map((p) => ({
      ...p,
      // Remove id (Mongo will create _id), but keep original id as productId
      productId: p.id,
      rating: p.rating || 0,
    }));
    await Product.insertMany(docs);
    console.log("✅ Products imported successfully");
    process.exit();
  } catch (err) {
    console.error("❌ Error importing products:", err);
    process.exit(1);
  }
}

importProducts();

// migrate-to-mongodb.js
// This script migrates all JSON data to MongoDB

import mongoose from "mongoose";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { Customer } from "./models/customer.js";
import { Product } from "./models/products.js";
import { Order } from "./models/order.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables
dotenv.config({ path: "database.env" });

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://localhost:27017/ahsok";

// Read JSON files
function readJSONFile(filename) {
  try {
    const filePath = path.join(__dirname, "data", filename);
    const data = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(data);
  } catch (err) {
    console.error(`❌ Error reading ${filename}:`, err.message);
    return [];
  }
}

async function migrateCustomers() {
  console.log("\n📦 Migrating Customers...");
  const customers = readJSONFile("customers.json");
  
  if (customers.length === 0) {
    console.log("⚠️  No customers to migrate");
    return;
  }

  // Clear existing customers
  await Customer.deleteMany({});
  console.log("🗑️  Cleared existing customers from MongoDB");

  let migrated = 0;
  for (const customer of customers) {
    try {
      await Customer.create({
        name: customer.name,
        email: customer.email,
        address: customer.address,
        password: customer.password,
        profileImage: customer.profileImage,
        lastLogin: customer.lastLogin ? new Date(customer.lastLogin) : null,
        cart: customer.cart || [],
        purchaseHistory: [] // Will be populated after orders migration
      });
      migrated++;
    } catch (err) {
      console.error(`❌ Error migrating customer ${customer.email}:`, err.message);
    }
  }

  console.log(`✅ Migrated ${migrated}/${customers.length} customers`);
}

async function migrateProducts() {
  console.log("\n📦 Migrating Products...");
  const products = readJSONFile("products.json");
  
  if (products.length === 0) {
    console.log("⚠️  No products to migrate");
    return;
  }

  // Clear existing products
  await Product.deleteMany({});
  console.log("🗑️  Cleared existing products from MongoDB");

  let migrated = 0;
  for (const product of products) {
    try {
      await Product.create({
        productId: product.id,
        name: product.name,
        category: product.category,
        brand: product.brand,
        price: product.price,
        description: product.description,
        image: product.image,
        stock: product.stock || 0,
        rating: product.rating || 0
      });
      migrated++;
    } catch (err) {
      console.error(`❌ Error migrating product ${product.name}:`, err.message);
    }
  }

  console.log(`✅ Migrated ${migrated}/${products.length} products`);
}

async function migrateOrders() {
  console.log("\n📦 Migrating Orders...");
  const orders = readJSONFile("orders.json");
  const customers = readJSONFile("customers.json");

  if (orders.length === 0) {
    console.log("⚠️  No orders to migrate");
    return;
  }

  // Clear existing orders
  await Order.deleteMany({});
  console.log("🗑️  Cleared existing orders from MongoDB");

  // Create a map of old customer IDs to MongoDB customer IDs
  const customerIdMap = {};
  for (const jsonCustomer of customers) {
    const mongoCustomer = await Customer.findOne({ email: jsonCustomer.email });
    if (mongoCustomer) {
      customerIdMap[jsonCustomer.id] = mongoCustomer._id;
    }
  }

  let migrated = 0;
  for (const order of orders) {
    try {
      // Find MongoDB customer ID using the old customer ID
      const mongoCustomerId = customerIdMap[order.customerId];

      if (!mongoCustomerId) {
        console.warn(`⚠️  Customer not found for order ${order.id} (customerId: ${order.customerId}), skipping...`);
        continue;
      }

      // Create order with proper structure
      // Capitalize status to match enum values
      let status = order.status || "Pending";
      status = status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();

      const newOrder = await Order.create({
        customer: mongoCustomerId,
        items: order.products.map(p => ({
          product: p.id || p.productId,
          quantity: p.quantity || 1
        })),
        totalPrice: order.total,
        status: status,
        orderDate: order.createdAt ? new Date(order.createdAt) : new Date()
      });

      // Add order to customer's purchase history
      await Customer.findByIdAndUpdate(mongoCustomerId, {
        $push: { purchaseHistory: newOrder._id }
      });

      migrated++;
    } catch (err) {
      console.error(`❌ Error migrating order ${order.id}:`, err.message);
    }
  }

  console.log(`✅ Migrated ${migrated}/${orders.length} orders`);
}

async function main() {
  try {
    console.log("🚀 Starting MongoDB Migration...");
    console.log(`📡 Connecting to: ${MONGODB_URI}`);

    // Connect to MongoDB
    await mongoose.connect(MONGODB_URI);
    console.log("✅ Connected to MongoDB");

    // Run migrations in order
    await migrateProducts();
    await migrateCustomers();
    await migrateOrders();

    console.log("\n🎉 Migration completed successfully!");
    console.log("\n📊 Summary:");
    console.log(`   - Customers: ${await Customer.countDocuments()}`);
    console.log(`   - Products: ${await Product.countDocuments()}`);
    console.log(`   - Orders: ${await Order.countDocuments()}`);

    console.log("\n⚠️  IMPORTANT: After verifying the data in MongoDB:");
    console.log("   1. Test your application thoroughly");
    console.log("   2. Backup your JSON files");
    console.log("   3. Delete the JSON files when you're confident");

  } catch (err) {
    console.error("❌ Migration failed:", err);
  } finally {
    await mongoose.connection.close();
    console.log("\n👋 Disconnected from MongoDB");
  }
}

main();


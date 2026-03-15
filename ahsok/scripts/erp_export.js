const dotenv = require('dotenv');
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const { Parser } = require('json2csv'); // Changed from 'parse' to 'Parser'

dotenv.config();

const uploadDir = path.join(__dirname, "../data/erp_exports");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

async function exportProducts() {
  try {
    // Connect to MongoDB
    await mongoose.connect(process.env.MONGODB_URI || "mongodb://localhost:27017/ahsok", {
      useNewUrlParser: true,
      useUnifiedTopology: true
    });
    
    console.log("✅ Connected to MongoDB");
    
    // Import Product model
    const { Product } = require('../models/Product');
    
    // Get all products
    const products = await Product.find({}).lean();
    console.log(`📦 Found ${products.length} products to export`);
    
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const jsonPath = path.join(uploadDir, `erp_export_${timestamp}.json`);
    const csvPath = path.join(uploadDir, `erp_export_${timestamp}.csv`);

    // Save JSON file
    fs.writeFileSync(jsonPath, JSON.stringify(products, null, 2));
    console.log(`✅ JSON exported: ${jsonPath}`);
    
    // Save CSV file
    try {
      const fields = ["productId", "name", "description", "price", "stock", "category", "brand"];
      const json2csvParser = new Parser({ fields });
      const csv = json2csvParser.parse(products);
      fs.writeFileSync(csvPath, csv);
      console.log(`✅ CSV exported: ${csvPath}`);
    } catch (csvError) {
      console.log("⚠️ CSV export failed, continuing with JSON only:", csvError.message);
    }

    console.log(`🎯 Exported ${products.length} products`);
    
    return {
      success: true,
      jsonFile: path.basename(jsonPath),
      csvFile: path.basename(csvPath),
      count: products.length
    };
    
  } catch (err) {
    console.error("❌ Export failed:", err);
    throw err;
  } finally {
    await mongoose.disconnect();
    console.log("🔌 MongoDB disconnected");
  }
}

// Run the export
if (require.main === module) {
  exportProducts().catch(err => {
    console.error("💥 Fatal error:", err);
    process.exit(1);
  });
}

module.exports = { exportProducts };
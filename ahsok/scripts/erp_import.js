const dotenv = require('dotenv');
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');

// Load environment variables
dotenv.config({ path: '../database.env' });

console.log("🚀 Starting ERP Import Process...");

// Connect to MongoDB
async function connectDB() {
  try {
    const mongoURI = process.env.MONGODB_URI || "mongodb://localhost:27017/ahsok";
    console.log(`📡 Connecting to MongoDB: ${mongoURI}`);
    
    await mongoose.connect(mongoURI, {
      useNewUrlParser: true,
      useUnifiedTopology: true
    });
    console.log("✅ Connected to MongoDB successfully");
    return true;
  } catch (error) {
    console.error("❌ MongoDB connection failed:", error.message);
    return false;
  }
}

// Robust JSON file reader
function readJsonFile(filePath) {
  try {
    console.log(`📖 Reading file: ${path.basename(filePath)}`);
    
    // Read file as buffer
    const buffer = fs.readFileSync(filePath);
    
    // Convert buffer to string
    let content = buffer.toString('utf8');
    
    // Remove BOM if present
    if (content.charCodeAt(0) === 0xFEFF) {
      console.log("⚠️  Removing UTF-8 BOM...");
      content = content.slice(1);
    }
    
    // Additional BOM detection
    if (buffer[0] === 0xEF && buffer[1] === 0xBB && buffer[2] === 0xBF) {
      console.log("⚠️  Removing UTF-8 BOM (EF BB BF)...");
      content = buffer.toString('utf8', 3);
    }
    
    content = content.trim();
    
    if (!content) {
      throw new Error("File is empty after BOM removal");
    }
    
    console.log(`📄 File size: ${content.length} characters`);
    console.log(`🔍 First 50 chars: "${content.substring(0, 50)}..."`);
    
    // Parse JSON
    const parsed = JSON.parse(content);
    
    // Handle both array and single object
    let productsArray;
    if (Array.isArray(parsed)) {
      console.log(`✅ Array detected: ${parsed.length} products`);
      productsArray = parsed;
    } else if (typeof parsed === 'object' && parsed !== null) {
      // Check if it's {products: [...]} format
      if (parsed.products && Array.isArray(parsed.products)) {
        console.log(`✅ {products: array} format detected: ${parsed.products.length} products`);
        productsArray = parsed.products;
      } else {
        // Single product object
        console.log(`✅ Single product object detected, converting to array`);
        productsArray = [parsed];
      }
    } else {
      throw new Error("JSON should be either an array of products, {products: array}, or a single product object");
    }
    
    console.log(`📊 Will process ${productsArray.length} product(s)`);
    return productsArray;
    
  } catch (error) {
    console.error(`❌ Error reading file: ${error.message}`);
    
    // Enhanced debugging
    try {
      const debugBuffer = fs.readFileSync(filePath);
      console.log("🔍 Debug - First 20 bytes (hex):", 
        debugBuffer.slice(0, 20).toString('hex'));
      console.log("🔍 Debug - First 100 chars:",
        debugBuffer.toString('utf8').substring(0, 100));
    } catch (debugError) {
      console.error("🔍 Debug failed:", debugError.message);
    }
    
    throw error;
  }
}

async function importProducts() {
  console.log("📦 Starting product import...");
  
  // Connect to database
  const connected = await connectDB();
  if (!connected) {
    console.log("❌ Cannot proceed without database connection");
    process.exit(1);
  }

  // Define paths
  const importDir = path.join(__dirname, "../data/erp_imports");
  const logDir = path.join(__dirname, "../data/erp_logs");
  
  // Create directories if they don't exist
  if (!fs.existsSync(logDir)) {
    fs.mkdirSync(logDir, { recursive: true });
  }

  // Find the most recent import file
  let importFile;
  try {
    const files = fs.readdirSync(importDir)
      .filter(file => file.endsWith('.json'))
      .sort()
      .reverse();

    if (files.length === 0) {
      console.log("❌ No import files found in data/erp_imports/");
      return;
    }

    importFile = path.join(importDir, files[0]);
    console.log(`📥 Found import file: ${files[0]}`);
  } catch (error) {
    console.error("❌ Error finding import files:", error.message);
    return;
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const logPath = path.join(logDir, `import_log_${timestamp}.json`);

  const log = {
    timestamp: new Date().toISOString(),
    file: path.basename(importFile),
    imported: 0,
    updated: 0,
    skipped: 0,
    errors: []
  };

  try {
    // Read and parse the import file
    const products = readJsonFile(importFile);
    console.log(`📊 Processing ${products.length} product(s)...`);

    // Import Product model
    const { Product } = require('../models/Product');

    // Process each product
    for (let i = 0; i < products.length; i++) {
      const item = products[i];
      
      try {
        console.log(`\n🔄 [${i + 1}/${products.length}] Processing: ${item.name || 'Unnamed Product'}`);

        // Extract fields with flexible field names
        const productId = item.productId || item.id || item.ProductID || item.ID || `ERP-FILE-${Date.now()}-${i}`;
        const name = item.name || item.Name || item.ProductName || 'Unnamed Product';
        const price = parseFloat(item.price || item.Price || 0);
        const description = item.description || item.Description || '';
        const stock = parseInt(item.stock || item.Stock || item.Quantity || 0);
        const category = item.category || item.Category || 'Uncategorized';
        const brand = item.brand || item.Brand || 'Unknown';
        const image = item.image || item.Image || '/images/placeholder.jpg';

        // Validate required fields
        if (!productId || !name || isNaN(price) || price <= 0) {
          log.skipped++;
          const reason = `Missing/invalid fields - ID: "${productId}", Name: "${name}", Price: ${price}`;
          log.errors.push({ item, reason });
          console.log(`   ⏭️ SKIPPED: ${reason}`);
          continue;
        }

        // Prepare product data
        const productData = {
          productId: productId.toString(),
          name: name.toString(),
          price: price,
          description: description.toString(),
          stock: Math.max(0, stock),
          category: category.toString(),
          brand: brand.toString(),
          image: image.toString(),
          rating: item.rating || 0,
          source: 'erp-file',
          lastUpdated: new Date(),
          createdAt: new Date()
        };

        console.log(`   📝 Product data:`, {
          productId: productData.productId,
          name: productData.name,
          price: productData.price,
          stock: productData.stock
        });

        // Check if product already exists and update/create accordingly
        const existingProduct = await Product.findOne({ productId: productData.productId });
        
        if (existingProduct) {
          await Product.updateOne(
            { productId: productData.productId },
            { $set: productData }
          );
          log.updated++;
          console.log(`   🔄 UPDATED: ${productData.name} (${productData.productId})`);
        } else {
          await Product.create(productData);
          log.imported++;
          console.log(`   ✅ IMPORTED: ${productData.name} (${productData.productId})`);
        }

      } catch (error) {
        log.skipped++;
        log.errors.push({
          item,
          reason: `Processing error: ${error.message}`
        });
        console.log(`   ❌ ERROR: ${error.message}`);
      }
    }

    // Save detailed log
    fs.writeFileSync(logPath, JSON.stringify(log, null, 2));
    
    console.log("\n🎉 IMPORT COMPLETED SUCCESSFULLY!");
    console.log("📊 FINAL SUMMARY:");
    console.log(`   ✅ Imported: ${log.imported} new products`);
    console.log(`   🔄 Updated: ${log.updated} existing products`);
    console.log(`   ⏭️ Skipped: ${log.skipped} products`);
    console.log(`   📝 Log saved to: ${logPath}`);

    // Archive the processed file
    const archiveDir = path.join(importDir, "processed");
    if (!fs.existsSync(archiveDir)) {
      fs.mkdirSync(archiveDir, { recursive: true });
    }
    
    const archiveFilename = `${timestamp}_${path.basename(importFile)}`;
    const archivePath = path.join(archiveDir, archiveFilename);
    fs.renameSync(importFile, archivePath);
    console.log(`📁 File archived to: ${archivePath}`);

  } catch (error) {
    console.error("❌ CRITICAL ERROR:", error.message);
    log.errors.push({
      reason: "Critical import failure", 
      error: error.message
    });
    fs.writeFileSync(logPath, JSON.stringify(log, null, 2));
  } finally {
    // Close database connection
    await mongoose.disconnect();
    console.log("👋 Disconnected from MongoDB");
  }
}

// Run the import
importProducts().catch(error => {
  console.error("💥 UNHANDLED ERROR:", error);
  process.exit(1);
});
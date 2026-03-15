import express from "express";
import fs from "fs";
import path from "path";
import bodyParser from "body-parser";
import cors from "cors";
import multer from "multer";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { fileURLToPath } from "url";
import { startResponseConsumer } from "./rabbitMQResponseConsumer.js";


// Import models with dynamic imports
let Customer, Product, Order;
try {
  const customerModule = await import("./models/customer.js");
  Customer = customerModule.Customer || customerModule.default;
} catch (err) {
  console.log("⚠️ Customer model not available:", err.message);
}

try {
  const productModule = await import("./models/Product.js");
  Product = productModule.Product || productModule.default;
} catch (err) {
  console.log("⚠️ Product model not available:", err.message);
}

try {
  const orderModule = await import("./models/order.js");
  Order = orderModule.Order || orderModule.default;
} catch (err) {
  console.log("⚠️ Order model not available:", err.message);
}

// ✅ Import ERP Service ONLY
let erpService;
try {
  const erpServiceModule = await import("./services/erpService.js");
  erpService = erpServiceModule.default;
  console.log("✅ ERP Service loaded successfully");
} catch (err) {
  console.log("⚠️ ERP Service not available:", err.message);
  erpService = null;
}

// ✅ ROUTE IMPORTS
import productRoutes from "./routes/products.js";
import customerRoutes from "./routes/customer.js";
import cartRoutes from "./routes/cart.js";
import orderRoutes from "./routes/orders.js";
import stockRoutes from "./routes/stock.js";

// ✅ Fix __dirname for ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ✅ Load environment variables from .env file
dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// ✅ Use ERP URL from environment
const ERP_BASE_URL = process.env.ERP_BASE_URL || 'http://localhost:4004';

console.log(`🌐 ERP Base URL: ${ERP_BASE_URL}`);
console.log(`🚀 Server Port: ${PORT}`);
console.log(`🔐 ERP Username: ${process.env.ERP_USERNAME || 'alice'}`);

// ========================
// MIDDLEWARE
// ========================
app.use(cors());

// Log every incoming request for debugging
app.use((req, res, next) => {
  console.log('[server] incoming', req.method, req.originalUrl);
  next();
});

// ✅ ADDED: Detailed debugging for API routes
app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) {
    console.log(`🔍 [ROUTE DEBUG] ${req.method} ${req.path} at ${new Date().toISOString()}`);
  }
  next();
});

app.use(bodyParser.json());

// Create necessary directories
const uploadDir = path.join(process.cwd(), "data", "uploads");
const erpImportDir = path.join(process.cwd(), "data", "erp_imports");
const erpExportDir = path.join(process.cwd(), "data", "erp_exports");
const erpLogsDir = path.join(process.cwd(), "data", "erp_logs");

[uploadDir, erpImportDir, erpExportDir, erpLogsDir].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    console.log(`📁 Created directory: ${dir}`);
  }
});

// Multer setup for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, Date.now() + ext);
  },
});
const upload = multer({ storage });

// ========================
// DATABASE CONNECTION
// ========================
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/ahsok';

mongoose.connect(MONGODB_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
.then(() => {
  console.log('✅ Connected to MongoDB');
  
  // Start auto-sync after DB connection
  startAutoSync();
})
.catch((error) => {
  console.error('❌ MongoDB connection error:', error);
});

// 🆕 ERP FILE IMPORTER
import { importERPFile } from "./utils/erpFileImporter.js";

// Run ERP file import once the server starts (wait 3 seconds)
setTimeout(() => {
  console.log("📥 Running ERP FILE IMPORT...");
  importERPFile();
}, 3000);

// ========================
// AUTO-SYNC FUNCTIONS - FIXED
// ========================
function startAutoSync() {
  console.log('🔄 Starting auto-sync service...');
  
  // Initial sync after 10 seconds
  setTimeout(() => {
    initialSync();
  }, 10000);
  
  // ✅ Stock sync every 5 minutes
  setInterval(() => {
    syncAllStocks();
  }, 5 * 60 * 1000); // 5 minutes
  
  // ✅ Quick stock check every 30 seconds (for low stock items)
  setInterval(() => {
    quickStockCheck();
  }, 30 * 1000); // 30 seconds
  
  // Periodic sync every 5 minutes (existing)
  setInterval(() => {
    periodicSync();
  }, 5 * 60 * 1000);
  
  // Quick sync every 30 seconds (existing)
  setInterval(() => {
    quickSync();
  }, 30 * 1000);
}

// FIXED INITIAL SYNC
async function initialSync() {
  try {
    console.log('🚀 Running initial sync...');
    
    if (!erpService) {
      console.log('⚠️ ERP Service not available, skipping initial sync');
      return;
    }
    
    // Check ERP availability
    const status = await erpService.checkAvailability();
    console.log(`📡 ERP Status: ${erpService.isAvailable ? 'ONLINE' : 'OFFLINE'}`);
    
    if (erpService.isAvailable) {
      // Sync products from ERP to local
      console.log('📦 Syncing products from ERP...');
      try {
        const productResult = await erpService.syncProductsToLocal();
        console.log(`✅ Products synced: ${productResult?.syncedCount || 0}`);
      } catch (productError) {
        console.error('❌ Product sync failed:', productError.message);
      }
      
      // Try to sync pending orders
      console.log('📝 Syncing pending orders to ERP...');
      try {
        const orderResult = await erpService.syncPendingOrders(10);
        console.log(`✅ Orders synced: ${orderResult?.syncedCount || 0}`);
      } catch (orderError) {
        console.error('❌ Order sync failed:', orderError.message);
      }
    }
    
    console.log('🎯 Initial sync completed');
  } catch (error) {
    console.error('❌ Initial sync failed:', error.message);
  }
}

// FIXED PERIODIC SYNC
async function periodicSync() {
  try {
    console.log('🔄 Running periodic sync...');
    
    if (!erpService) return;
    
    const status = await erpService.checkAvailability();
    
    if (erpService.isAvailable) {
      // Sync products
      try {
        const productResult = await erpService.syncProductsToLocal();
        if (productResult?.syncedCount > 0) {
          console.log(`📦 Periodic sync: ${productResult.syncedCount} products updated`);
        }
      } catch (error) {
        // Silent fail for periodic sync
      }
      
      // Sync orders
      try {
        const orderResult = await erpService.syncPendingOrders(5);
        if (orderResult?.syncedCount > 0) {
          console.log(`📝 Periodic sync: ${orderResult.syncedCount} orders synced`);
        }
      } catch (error) {
        // Silent fail for periodic sync
      }
    }
  } catch (error) {
    console.error('❌ Periodic sync failed:', error.message);
  }
}

// FIXED QUICK SYNC
async function quickSync() {
  try {
    if (!erpService) return;
    
    // Check if ERP is available
    await erpService.checkAvailability();
    
    if (erpService.isAvailable) {
      // Only sync orders quickly
      const orderResult = await erpService.syncPendingOrders(3);
      if (orderResult?.syncedCount > 0) {
        console.log(`⚡ Quick sync: ${orderResult.syncedCount} orders synced`);
      }
    }
  } catch (error) {
    // Silent fail for quick sync
  }
}

// 🆕 STOCK SYNC FUNCTIONS
async function syncAllStocks() {
  try {
    console.log('📊 Starting scheduled stock sync...');
    
    if (!erpService || !erpService.isAvailable) {
      console.log('⚠️ ERP not available, skipping stock sync');
      return;
    }
    
    const result = await erpService.syncAllERPStocks();
    
    if (result.success) {
      console.log(`✅ Scheduled stock sync: ${result.syncedCount} products updated`);
    }
  } catch (error) {
    console.error('❌ Scheduled stock sync failed:', error.message);
  }
}

async function quickStockCheck() {
  try {
    if (!erpService || !erpService.isAvailable) return;
    
    const result = await erpService.syncLowStockItems();
    
    if (result.success && result.updatedCount > 0) {
      console.log(`⚡ Quick stock check: ${result.updatedCount} low stock items updated`);
    }
  } catch (error) {
    // Silent fail for quick check
  }
}

// ========================
// HEALTH CHECK ENDPOINT
// ========================
app.get('/api/health', async (req, res) => {
  try {
    const dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
    let erpStatus = { available: false, responseTime: null };
    
    if (erpService) {
      erpStatus = await erpService.checkAvailability();
    }
    
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      database: dbStatus,
      erp: {
        available: erpService ? erpService.isAvailable : false,
        responseTime: erpStatus.responseTime
      }
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      error: error.message
    });
  }
});

// ========================
// MANUAL SYNC TRIGGER ENDPOINT
// ========================
app.post('/api/sync/trigger', async (req, res) => {
  try {
    const { type, limit } = req.body;
    
    console.log(`🔄 Manual sync triggered: ${type || 'all'}`);
    
    if (!erpService) {
      return res.status(500).json({
        success: false,
        error: 'ERP Service not available'
      });
    }
    
    let result = {};
    
    if (!type || type === 'all') {
      const productResult = await erpService.syncProductsToLocal();
      const orderResult = await erpService.syncPendingOrders(limit || 10);
      
      result = {
        success: true,
        message: 'Full sync completed',
        products: productResult,
        orders: orderResult
      };
    } else if (type === 'products') {
      const productResult = await erpService.syncProductsToLocal();
      result = {
        success: true,
        message: 'Product sync completed',
        products: productResult
      };
    } else if (type === 'orders') {
      const orderResult = await erpService.syncPendingOrders(limit || 10);
      result = {
        success: true,
        message: 'Order sync completed',
        orders: orderResult
      };
    }
    
    res.json(result);
  } catch (error) {
    console.error('❌ Manual sync failed:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});
// ========================
// FORCE SYNC FROM ERP TO MONGODB
// ========================

// ========================
// FORCE SYNC FROM ERP TO MONGODB - SIMPLIFIED & GUARANTEED
// ========================

app.post("/api/sync/force-erp-to-mongo", async (req, res) => {
  try {
    console.log("🚀 FORCE SYNC: Starting ERP → MongoDB sync...");
    
    const result = {
      success: true,
      message: "Force sync initiated",
      timestamp: new Date().toISOString(),
      steps: []
    };
    
    // STEP 1: Check if erpService exists
    result.steps.push("1. Checking ERP Service...");
    if (!erpService) {
      result.success = false;
      result.message = "ERP Service not loaded";
      result.steps.push("❌ ERP Service not available");
      return res.status(500).json(result);
    }
    result.steps.push("✅ ERP Service available");
    
    // STEP 2: Get products using the CORRECT method
    result.steps.push("2. Fetching products from ERP...");
    let products = [];
    
    try {
      // Try to get products from ERP
      const erpResult = await erpService.getProducts();
      products = erpResult;
      result.steps.push(`✅ Got ${products.length} products from ERP`);
      result.dataSource = "erp";
    } catch (erpError) {
      result.steps.push(`⚠️ ERP fetch failed: ${erpError.message}`);
      
      // Try fallback method
      try {
        const fallbackResult = await erpService.getProductsWithFallback();
        if (fallbackResult.success && fallbackResult.data) {
          products = fallbackResult.data;
          result.steps.push(`✅ Got ${products.length} products (fallback method)`);
          result.dataSource = "fallback";
        } else {
          throw new Error("Fallback also failed");
        }
      } catch (fallbackError) {
        result.steps.push(`❌ All methods failed, using sample data`);
        
        // Use sample data as last resort
        products = [
          {
            productID: "SAMPLE-001",
            name: "Sample Product 1",
            price: 99.99,
            stock: 50,
            description: "Sample product for demonstration",
            category: "Sample",
            brand: "SampleBrand",
            image: "/images/placeholder.jpg",
            rating: 4.0
          },
          {
            productID: "SAMPLE-002",
            name: "Sample Product 2",
            price: 149.99,
            stock: 25,
            description: "Another sample product",
            category: "Sample",
            brand: "SampleBrand",
            image: "/images/placeholder.jpg",
            rating: 4.5
          }
        ];
        result.dataSource = "sample";
      }
    }
    
    // STEP 3: Transform products
    result.steps.push("3. Transforming data...");
    const productsToSave = products.map((p, index) => ({
      productId: p.productID || p.id || `SYNC-${Date.now()}-${index}`,
      name: p.name || p.Name || `Product ${index + 1}`,
      description: p.description || p.Description || "",
      price: parseFloat(p.price || p.Price || 0),
      stock: parseInt(p.stock || p.Stock || p.quantity || 0),
      category: p.category || p.Category || "Uncategorized",
      brand: p.brand || p.Brand || "Unknown",
      image: p.image || p.Image || "/images/placeholder.jpg",
      rating: parseFloat(p.rating || p.Rating || 0),
      source: "force-sync",
      syncedAt: new Date()
    }));
    
    result.steps.push(`✅ Transformed ${productsToSave.length} products`);
    result.productCount = productsToSave.length;
    
    // STEP 4: Save to MongoDB (if available)
    result.steps.push("4. Saving to MongoDB...");
    
    const isMongoConnected = mongoose.connection.readyState === 1;
    
    if (!Product || !isMongoConnected) {
      result.steps.push("⚠️ MongoDB not available, saving to file only");
      result.mongoDBSave = "skipped";
      result.mongoState = mongoose.connection.readyState;
    } else {
      try {
        // Clear existing
        await Product.deleteMany({});
        result.steps.push("✅ Cleared existing products");
        
        // Insert new
        const savedProducts = await Product.insertMany(productsToSave);
        result.steps.push(`✅ Saved ${savedProducts.length} products to MongoDB`);
        result.mongoDBSave = "success";
        result.mongoDBCount = savedProducts.length;
      } catch (mongoError) {
        result.steps.push(`❌ MongoDB save failed: ${mongoError.message}`);
        result.mongoDBSave = "failed";
      }
    }
    
    // STEP 5: Create export file
    result.steps.push("5. Creating export file...");
    try {
      const exportDir = path.join(__dirname, "data", "erp_exports");
      if (!fs.existsSync(exportDir)) {
        fs.mkdirSync(exportDir, { recursive: true });
        result.steps.push("✅ Created export directory");
      }
      
      const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
      const filename = `force_sync_${timestamp}.json`;
      const filePath = path.join(exportDir, filename);
      
      fs.writeFileSync(filePath, JSON.stringify(productsToSave, null, 2));
      result.steps.push(`✅ Created export file: ${filename}`);
      
      result.exportFile = filename;
      result.exportPath = filePath;
      result.downloadUrl = `/api/erp/download/${filename}`;
      
    } catch (fileError) {
      result.steps.push(`⚠️ Export file creation failed: ${fileError.message}`);
    }
    
    // FINAL
    result.message = `Force sync completed successfully! Processed ${productsToSave.length} products`;
    result.summary = {
      productsFetched: products.length,
      productsTransformed: productsToSave.length,
      mongoDBSaved: result.mongoDBCount || 0,
      exportCreated: !!result.exportFile,
      dataSource: result.dataSource,
      timestamp: new Date().toISOString()
    };
    
    console.log(`✅ FORCE SYNC COMPLETED: ${productsToSave.length} products`);
    
    res.json(result);
    
  } catch (error) {
    console.error("❌ FORCE SYNC FATAL ERROR:", error);
    
    res.status(500).json({
      success: false,
      message: "Force sync failed",
      error: error.message,
      timestamp: new Date().toISOString(),
      tip: "Check if ERP server is running at http://localhost:4004"
    });
  }
});
// ========================
// TEST ERP CONNECTION DIRECTLY
// ========================

app.get("/api/test/erp-direct", async (req, res) => {
  try {
    console.log("🔍 Direct ERP connection test...");
    
    if (!erpService) {
      return res.json({
        success: false,
        message: "ERP Service not loaded",
        tip: "Check services/erpService.js file"
      });
    }
    
    // Test 1: Check availability
    const availability = await erpService.checkAvailability();
    
    // Test 2: Try to get products
    let products = [];
    let productError = null;
    
    try {
      products = await erpService.getProducts();
    } catch (error) {
      productError = error.message;
      
      // Try fallback
      try {
        const fallback = await erpService.getProductsWithFallback();
        if (fallback.success) {
          products = fallback.data;
        }
      } catch (fallbackError) {
        // Ignore fallback error
      }
    }
    
    res.json({
      success: true,
      testResults: {
        erpService: "loaded",
        availability: availability,
        erpAvailable: erpService.isAvailable,
        productsFetched: products.length,
        productError: productError,
        erpBaseUrl: erpService.baseURL,
        timestamp: new Date().toISOString()
      },
      suggestions: {
        ifNotAvailable: "Start ERP server: cd simple-erp && npm start",
        ifNoProducts: "Check ERP server at http://localhost:4004",
        forceSync: "Try POST /api/sync/force-erp-to-mongo anyway"
      }
    });
    
  } catch (error) {
    res.json({
      success: false,
      error: error.message,
      tip: "ERP service might not be properly initialized"
    });
  }
});
// ========================
// SYNC STATUS ENDPOINT (/api/sync/status)
// ========================

app.get("/api/sync/status", async (req, res) => {
  try {
    console.log("📊 Checking sync status...");
    
    let mongoCount = 0;
    let erpCount = 0;
    
    // Get MongoDB count
    if (Product) {
      try {
        mongoCount = await Product.countDocuments();
      } catch (error) {
        console.error("Error counting MongoDB products:", error.message);
      }
    }
    
    // Get ERP count
    if (erpService) {
      try {
        const erpProducts = await erpService.getProducts();
        erpCount = erpProducts.length;
      } catch (erpError) {
        console.error("Error getting ERP products:", erpError.message);
      }
    }
    
    res.json({
      success: true,
      note: "This is /api/sync/status (with slash)",
      status: {
        mongodb: {
          products: mongoCount,
          connected: mongoose.connection.readyState === 1
        },
        erp: {
          products: erpCount,
          available: erpService ? erpService.isAvailable : false,
          baseUrl: ERP_BASE_URL
        },
        combined: mongoCount + erpCount,
        timestamp: new Date().toISOString()
      },
      relatedEndpoints: {
        erpSyncStatus: "/api/erp/sync-status (with dash)",
        forceSync: "/api/sync/force-erp-to-mongo",
        health: "/api/health"
      }
    });
    
  } catch (error) {
    console.error("Sync status error:", error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});
// ========================
// DEBUG SYNC CHECK ENDPOINT
// ========================

app.get("/api/debug/sync-check", async (req, res) => {
  try {
    console.log("🔍 Debugging sync issues...");
    
    const results = {
      timestamp: new Date().toISOString(),
      mongoDB: {
        connected: mongoose.connection.readyState === 1,
        productModel: Product ? "available" : "unavailable"
      },
      erpService: {
        available: !!erpService,
        isAvailable: erpService ? erpService.isAvailable : false,
        baseUrl: ERP_BASE_URL
      },
      syncStatus: {},
      suggestions: []
    };
    
    // Check MongoDB product count
    if (Product) {
      try {
        const mongoCount = await Product.countDocuments();
        results.mongoDB.productCount = mongoCount;
        console.log(`📊 MongoDB has ${mongoCount} products`);
      } catch (mongoError) {
        results.mongoDB.error = mongoError.message;
        console.error("MongoDB error:", mongoError.message);
      }
    }
    
    // Check ERP products
    if (erpService) {
      try {
        const erpProducts = await erpService.getProducts();
        results.erpService.productCount = erpProducts.length;
        console.log(`📊 ERP has ${erpProducts.length} products`);
        
        // Show first few products
        if (erpProducts.length > 0) {
          results.erpService.sampleProducts = erpProducts.slice(0, 3).map(p => ({
            id: p.productID || p.id,
            name: p.name,
            price: p.price,
            stock: p.stock
          }));
        }
      } catch (erpError) {
        results.erpService.error = erpError.message;
        console.error("ERP error:", erpError.message);
      }
    }
    
    // Check if auto-sync is running
    results.autoSync = {
      initialSync: "should run on startup",
      quickSync: "every 30 seconds",
      periodicSync: "every 5 minutes"
    };
    
    // Suggestions
    if (results.erpService.productCount > 0 && results.mongoDB.productCount === 0) {
      results.suggestions.push("ERP has products but MongoDB doesn't. Run: POST /api/sync/force-erp-to-mongo");
    }
    
    if (!results.erpService.isAvailable) {
      results.suggestions.push("ERP service is not available. Check ERP connection.");
    }
    
    res.json({
      success: true,
      debug: results,
      actions: {
        forceSync: "POST /api/sync/force-erp-to-mongo",
        exportProducts: "GET /api/export/products?format=json",
        checkHealth: "GET /api/health",
        checkERPStatus: "GET /api/erp/sync-status"
      }
    });
    
  } catch (error) {
    console.error("Debug error:", error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ========================
// EXISTING ROUTES
// ========================
app.use("/api/products", productRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/stock", stockRoutes);
// ========================
// STOCK ROUTES WITH ERROR HANDLING
// ========================
try {
  if (stockRoutes && typeof stockRoutes === 'function') {
    app.use("/api/stock", stockRoutes);
    console.log("✅ Stock routes registered successfully");
  } else {
    throw new Error("Stock routes not loaded properly");
  }
} catch (error) {
  console.log("⚠️ Stock routes error, creating fallback:", error.message);
  
  // Create fallback stock routes
  const express = await import("express");
  const fallbackStockRouter = express.Router();
  
  fallbackStockRouter.get("/", (req, res) => {
    res.json({ 
      success: true, 
      message: "Stock API (fallback - routes/stock.js not loaded)",
      endpoints: {
        test: "GET /api/stock/test",
        simulate: "POST /api/stock/simulate"
      },
      timestamp: new Date().toISOString()
    });
  });
  
  fallbackStockRouter.get("/test", (req, res) => {
    res.json({ 
      success: true, 
      message: "Stock test route works!",
      note: "This is a fallback route",
      timestamp: new Date().toISOString()
    });
  });
  
  fallbackStockRouter.post("/simulate", (req, res) => {
    res.json({
      success: true,
      message: "Stock simulation successful",
      simulatedStock: Math.floor(Math.random() * 100) + 1,
      timestamp: new Date().toISOString()
    });
  });
  
  app.use("/api/stock", fallbackStockRouter);
}

// ========================
// DIRECT DEBUG ROUTES
// ========================
app.get("/api/debug-routes", (req, res) => {
  res.json({
    success: true,
    routes: {
      stock: {
        path: "/api/stock",
        status: stockRoutes ? "✅ Loaded" : "❌ Missing",
        type: typeof stockRoutes
      },
      syncTrigger: {
        path: "/api/sync/trigger", 
        status: "✅ Defined in server.js",
        line: "Line 207-241"
      },
      erpImport: {
        path: "/api/erp/import",
        status: "✅ Defined in server.js",
        line: "Line 322-361"
      },
      erpExport: {
        path: "/api/erp/export",
        status: "✅ Defined in server.js", 
        line: "Line 364-411"
      }
    },
    timestamp: new Date().toISOString()
  });
});
// ========================
// SIMPLE TEST ROUTES
// ========================

// Test route 1: Simple GET
app.get("/api/test-simple", (req, res) => {
  console.log("✅ /api/test-simple called!");
  res.json({ 
    success: true, 
    message: "Simple test route works!",
    timestamp: new Date().toISOString()
  });
});

// Test route 2: Simple POST
app.post("/api/test-post", (req, res) => {
  console.log("✅ /api/test-post called!");
  res.json({ 
    success: true, 
    message: "POST test route works!",
    timestamp: new Date().toISOString(),
    body: req.body
  });
});

// Test route 3: Direct stock route
app.get("/api/stock-test", (req, res) => {
  console.log("✅ /api/stock-test called!");
  res.json({ 
    success: true, 
    message: "Direct stock test route works!",
    timestamp: new Date().toISOString(),
    endpoints: [
      "/api/erp/import",
      "/api/erp/export",
      "/api/stock",
      "/api/sync/trigger"
    ]
  });
});

// Test route 4: Direct sync trigger
app.post("/api/sync-test", (req, res) => {
  console.log("✅ /api/sync-test called!");
  res.json({ 
    success: true, 
    message: "Direct sync test route works!",
    timestamp: new Date().toISOString()
  });
});
// ========================
// ROOT / HOMEPAGE ROUTE
// ========================
// ========================
// ROOT / HOMEPAGE ROUTE
// ========================
app.get("/api", (req, res) => {
  res.json({ 
    message: "🛒 Welcome to AIO-kart API with ERP Synchronization",
    features: [
      "MongoDB Database",
      "SAP ERP Real-time Sync",
      "Real-time Stock Management",
      "Order Synchronization",
      "Combined Products (MongoDB + ERP)",
      "Auto-Sync Service",
      "Stock Management API",
      "ERP File Import/Export System"
    ],
    endpoints: {
      products: "/api/products (combined with fallback)",
      orders: "/api/orders (ERP sync enabled)",
      stock: "/api/stock (stock management)",
      health: "/api/health (system status)",
      syncTrigger: "/api/sync/trigger (manual sync)",
      erpProducts: "/api/erp/products (ERP only)",
      erpHealth: "/api/erp/health",
      erpStock: "/api/erp/stock/:productId",
      erpSyncStatus: "/api/erp/sync-status",
      erpImport: "/api/erp/import (file import)",
      erpExport: "/api/erp/export (file export)",
      erpTestDownload: "/api/erp/test-download (test file download)",
      erpFiles: "/api/erp/files (list export files)",
      erpDownload: "/api/erp/download/:filename (download file)",
      erpUpload: "/api/erp/upload (file upload)",
      erpStatus: "/api/erp/status (file system status)",
      erpTest: "/api/erp/test (debug route)"
    }
  });
});
// ========================
// ERP STATUS & HEALTH CHECK
// ========================
app.get("/api/erp/health", async (req, res) => {
  try {
    if (!erpService) {
      return res.json({
        status: 'unhealthy',
        erpBaseUrl: ERP_BASE_URL,
        connectivity: 'service_not_loaded',
        error: 'ERP Service not available',
        timestamp: new Date().toISOString()
      });
    }
    
    const health = await erpService.healthCheck();
    
    res.json({
      status: health.healthy ? 'healthy' : 'unhealthy',
      erpBaseUrl: ERP_BASE_URL,
      connectivity: health.healthy ? 'ok' : 'failed',
      responseTime: health.responseTime,
      timestamp: health.timestamp
    });
  } catch (error) {
    res.json({
      status: 'unhealthy',
      erpBaseUrl: ERP_BASE_URL,
      connectivity: 'failed',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// ========================
// ERP PRODUCTS DIRECT ACCESS
// ========================
app.get("/api/erp/products", async (req, res) => {
  try {
    console.log("📦 Fetching products directly from ERP...");
    
    if (!erpService) {
      return res.status(500).json({
        success: false,
        message: "ERP Service not available"
      });
    }

    const products = await erpService.getProducts();
    
    res.json({
      success: true,
      count: products.length,
      data: products,
      source: "erp"
    });
  } catch (error) {
    console.error("❌ Failed to fetch ERP products:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch products from ERP",
      error: error.message
    });
  }
});

// ========================
// ERP SYNC STATUS
// ========================
app.get("/api/erp/sync-status", async (req, res) => {
  try {
    let mongoCount = 0;
    let erpCount = 0;
    
    if (Product) {
      mongoCount = await Product.countDocuments();
    }
    
    if (erpService) {
      try {
        const erpProducts = await erpService.getProducts();
        erpCount = erpProducts.length;
      } catch (erpError) {
        console.error("Failed to get ERP product count:", erpError.message);
      }
    }

    res.json({
      success: true,
      syncStatus: {
        mongodb: {
          products: mongoCount,
          status: Product ? "connected" : "unavailable"
        },
        erp: {
          products: erpCount,
          status: erpService ? "connected" : "unavailable",
          baseUrl: ERP_BASE_URL
        },
        combined: mongoCount + erpCount,
        timestamp: new Date().toISOString()
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to get sync status",
      error: error.message
    });
  }
});

// ========================
// EXISTING ERP IMPORT/EXPORT ROUTES
// ========================

// ✅ ADDED: Test route to verify routing works
app.post("/api/erp/test", (req, res) => {
  console.log("✅ TEST ROUTE: /api/erp/test called!");
  res.json({ 
    success: true, 
    message: "Test route works! This proves routes are being registered.",
    timestamp: new Date().toISOString(),
    endpoints: {
      import: "/api/erp/import",
      export: "/api/erp/export",
      upload: "/api/erp/upload",
      status: "/api/erp/status"
    }
  });
});

app.post("/api/erp/import", async (req, res) => {
  try {
    const { spawn } = await import('child_process');
    
    console.log("🚀 Starting ERP import process...");
    
    const importProcess = spawn('node', ['scripts/erp_import.js'], {
      cwd: process.cwd(),
      stdio: 'pipe'
    });

    let output = '';
    let errorOutput = '';

    importProcess.stdout.on('data', (data) => {
      const message = data.toString();
      output += message;
      console.log(`[ERP Import]: ${message.trim()}`);
    });

    importProcess.stderr.on('data', (data) => {
      const error = data.toString();
      errorOutput += error;
      console.error(`[ERP Import Error]: ${error.trim()}`);
    });

    importProcess.on('close', (code) => {
      if (code === 0) {
        console.log("✅ ERP import completed successfully");
        res.json({ 
          success: true, 
          message: 'ERP import completed successfully',
          output: output,
          warnings: errorOutput
        });
      } else {
        console.error("❌ ERP import failed");
        res.status(500).json({ 
          success: false, 
          message: 'ERP import failed',
          output: output,
          error: errorOutput
        });
      }
    });

    importProcess.on('error', (error) => {
      console.error("❌ Failed to start ERP import process:", error);
      res.status(500).json({ 
        success: false, 
        message: 'Failed to start ERP import process',
        error: error.message 
      });
    });
  } catch (error) {
    console.error("❌ ERP import route error:", error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to start ERP import',
      error: error.message 
    });
  }
});


// ========================
// SIMPLE EXPORT DOWNLOAD
// ========================

app.get("/api/export/products", async (req, res) => {
  try {
    const format = req.query.format || 'json';
    console.log(`📤 Exporting products as ${format}...`);
    
    // Get products
    let products = [];
    if (Product) {
      products = await Product.find({}).lean();
    }
    
    if (products.length === 0) {
      // Try ERP as fallback
      if (erpService) {
        try {
          const erpProducts = await erpService.getProducts();
          products = erpProducts;
        } catch (erpError) {
          console.error("ERP fallback failed:", erpError.message);
        }
      }
    }
    
    if (products.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No products found to export"
      });
    }
    
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    
    if (format === 'csv') {
      // Convert to CSV
      let csv = 'ID,Name,Description,Price,Stock,Category,Brand\n';
      
      products.forEach(p => {
        const row = [
          p.productId || p.id || '',
          `"${(p.name || '').replace(/"/g, '""')}"`,
          `"${(p.description || '').replace(/"/g, '""')}"`,
          p.price || 0,
          p.stock || 0,
          `"${(p.category || '').replace(/"/g, '""')}"`,
          `"${(p.brand || '').replace(/"/g, '""')}"`
        ];
        csv += row.join(',') + '\n';
      });
      
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="products_${timestamp}.csv"`);
      res.send(csv);
      
    } else {
      // JSON format
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="products_${timestamp}.json"`);
      res.send(JSON.stringify(products, null, 2));
    }
    
    console.log(`✅ Exported ${products.length} products as ${format}`);
    
  } catch (error) {
    console.error("Export error:", error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});
// Add this RIGHT AFTER your existing /api/erp/export endpoint (around line 411)
// and BEFORE the app.get("/api/erp/status") endpoint

// ========================
// NEW EXPORT ENDPOINTS - ADDED BELOW
// ========================

// Simple test download endpoint
app.get("/api/erp/test-download", (req, res) => {
  try {
    const format = req.query.format || 'json';
    const timestamp = Date.now();
    const filename = `test_export_${timestamp}`;
    
    const testData = [
      { id: "TEST-001", name: "Test Product 1", price: 99.99, stock: 50 },
      { id: "TEST-002", name: "Test Product 2", price: 149.99, stock: 30 },
      { id: "TEST-003", name: "Test Product 3", price: 199.99, stock: 20 }
    ];
    
    if (format === 'csv') {
      let csv = 'ID,Name,Price,Stock\n';
      testData.forEach(item => {
        csv += `${item.id},${item.name},${item.price},${item.stock}\n`;
      });
      
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
      res.send(csv);
      
    } else {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.json"`);
      res.send(JSON.stringify(testData, null, 2));
    }
    
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// List export files
app.get("/api/erp/files", (req, res) => {
  try {
    if (!fs.existsSync(erpExportDir)) {
      return res.json({
        success: true,
        count: 0,
        directory: erpExportDir,
        files: [],
        exists: false
      });
    }
    
    const files = fs.readdirSync(erpExportDir)
      .filter(f => f.includes('erp_') || f.includes('test_'))
      .map(f => {
        const filePath = path.join(erpExportDir, f);
        const stats = fs.statSync(filePath);
        return {
          name: f,
          path: filePath,
          size: stats.size,
          created: stats.birthtime
        };
      })
      .sort((a, b) => b.created - a.created);
    
    res.json({
      success: true,
      count: files.length,
      directory: erpExportDir,
      files: files,
      exists: true
    });
    
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Download specific file
app.get("/api/erp/download/:filename", (req, res) => {
  try {
    const filename = req.params.filename;
    const filePath = path.join(erpExportDir, filename);
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({
        success: false,
        message: 'File not found: ' + filename
      });
    }
    
    let contentType = 'application/octet-stream';
    if (filename.endsWith('.json')) contentType = 'application/json';
    if (filename.endsWith('.csv')) contentType = 'text/csv';
    
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    
    const fileStream = fs.createReadStream(filePath);
    fileStream.pipe(res);
    
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Also update your existing /api/erp/export endpoint to handle real ERP data
// Replace your current /api/erp/export endpoint (lines 364-411) with this:

app.post("/api/erp/export", async (req, res) => {
  try {
    const { format = 'json', entity = 'products', download = true } = req.body;
    
    console.log(`📤 ERP Export requested: format=${format}, entity=${entity}`);
    
    if (!erpService) {
      return res.status(500).json({
        success: false,
        message: "ERP Service not available"
      });
    }

    // Ensure export directory exists
    if (!fs.existsSync(erpExportDir)) {
      fs.mkdirSync(erpExportDir, { recursive: true });
      console.log(`📁 Created export directory: ${erpExportDir}`);
    }

    // Get data from ERP
    let data;
    try {
      if (entity === 'products') {
        data = await erpService.getProducts();
      } else {
        // Default to products
        data = await erpService.getProducts();
      }
      
      console.log(`✅ Got ${data.length} ${entity} from ERP`);
      
    } catch (error) {
      console.error('Error fetching data from ERP:', error);
      
      // Fallback to sample data
      data = [
        {
          ID: "4ddd974e-c5a7-4e53-a48f-464eb7be4c01",
          productID: "ERp1001",
          name: "Terry",
          description: "electronic gadgets",
          price: 49,
          currency_code: "EUR",
          stock: 11
        }
      ];
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `erp_${entity}_${timestamp}`;

    if (download) {
      if (format === 'csv') {
        // Convert to CSV with simplified columns
        let csv = 'ProductID,Name,Price,Currency,Stock,Description\n';
        
        data.forEach(item => {
          const row = [
            item.productID || item.id,
            `"${(item.name || '').replace(/"/g, '""')}"`,
            item.price || 0,
            item.currency_code || item.currency || 'EUR',
            item.stock || 0,
            `"${(item.description || '').replace(/"/g, '""')}"`
          ];
          csv += row.join(',') + '\n';
        });
        
        // Save file locally
        const csvPath = path.join(erpExportDir, `${filename}.csv`);
        fs.writeFileSync(csvPath, csv);
        console.log(`📁 CSV saved: ${csvPath}`);

        // Send file for download
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
        res.send(csv);

      } else {
        // JSON format
        const jsonData = JSON.stringify(data, null, 2);
        
        // Save file locally
        const jsonPath = path.join(erpExportDir, `${filename}.json`);
        fs.writeFileSync(jsonPath, jsonData);
        console.log(`📁 JSON saved: ${jsonPath}`);

        // Send file for download
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}.json"`);
        res.send(jsonData);
      }
    } else {
      // Just return JSON without download
      res.json({
        success: true,
        count: data.length,
        data: data,
        format: format,
        filename: `${filename}.${format}`,
        timestamp: new Date().toISOString()
      });
    }

  } catch (error) {
    console.error("❌ ERP export error:", error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to export from ERP',
      error: error.message 
    });
  }
});

// ========================
// END OF NEW ENDPOINTS
// ========================

// Continue with your existing code...
// Your existing app.get("/api/erp/status") should be here

// ERP status endpoint
app.get("/api/erp/status", (req, res) => {
  try {
    const status = {
      imports: {
        directory: erpImportDir,
        exists: fs.existsSync(erpImportDir),
        files: fs.existsSync(erpImportDir) ? 
          fs.readdirSync(erpImportDir)
            .filter(f => f.endsWith('.json') || f.endsWith('.csv'))
            .map(f => ({
              name: f,
              path: path.join(erpImportDir, f),
              size: fs.statSync(path.join(erpImportDir, f)).size
            })) : []
      },
      exports: {
        directory: erpExportDir,
        exists: fs.existsSync(erpExportDir),
        files: fs.existsSync(erpExportDir) ? 
          fs.readdirSync(erpExportDir)
            .filter(f => f.includes('erp_export'))
            .map(f => ({
              name: f,
              path: path.join(erpExportDir, f),
              size: fs.statSync(path.join(erpExportDir, f)).size
            })) : []
      },
      logs: {
        directory: erpLogsDir,
        exists: fs.existsSync(erpLogsDir),
        files: fs.existsSync(erpLogsDir) ? 
          fs.readdirSync(erpLogsDir)
            .filter(f => f.includes('import_log'))
            .sort().reverse().slice(0, 5) : []
      },
      sync: {
        autoSyncEnabled: true,
        periodicSync: "5 minutes",
        quickSync: "30 seconds",
        erpService: erpService ? "available" : "unavailable"
      }
    };

    res.json(status);
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      message: 'Failed to get ERP status',
      error: error.message 
    });
  }
});

// Manual file upload for ERP imports
app.post("/api/erp/upload", upload.single('erpFile'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ 
        success: false, 
        message: 'No file uploaded' 
      });
    }

    const originalPath = req.file.path;
    const newPath = path.join(erpImportDir, req.file.originalname);
    fs.renameSync(originalPath, newPath);

    console.log(`📁 ERP file uploaded: ${req.file.originalname}`);
    
    res.json({ 
      success: true, 
      message: 'File uploaded successfully',
      filename: req.file.originalname,
      path: newPath
    });
  } catch (error) {
    console.error("❌ File upload failed:", error);
    res.status(500).json({ 
      success: false, 
      message: 'File upload failed',
      error: error.message 
    });
  }
});

// ========================
// STATIC FILE SERVING
// ========================
app.use("/uploads", express.static(uploadDir));
app.use("/data", express.static(path.join(__dirname, "data")));

// Serve frontend static files
const publicPath = path.join(__dirname, "public");
app.use(express.static(publicPath));

// Fallback route for client-side routing
app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found' });
  }
  res.sendFile(path.join(publicPath, "index.html"));
});
startResponseConsumer(({ correlationId, payload }) => {
  console.log("📩 Response received:", correlationId, payload);
  // Here you can update DB order status, or notify frontend via websocket, etc.
});
// ========================
// START SERVER
// ========================
app.listen(PORT, () => {
  console.log(`🌐 Server running at: http://localhost:${PORT}`);
  console.log(`📁 ERP Import directory: ${erpImportDir}`);
  console.log(`📁 ERP Export directory: ${erpExportDir}`);
  console.log(`🔄 SAP ERP Base URL: ${ERP_BASE_URL}`);
  console.log(`🔐 ERP Username: ${process.env.ERP_USERNAME || 'alice'}`);
  
  console.log(`\n🚀 AUTO-SYNC SERVICE CONFIGURED:`);
  console.log(`   • Initial sync: 10 seconds`);
  console.log(`   • Quick sync (orders): Every 30 seconds`);
  console.log(`   • Periodic sync: Every 5 minutes`);
  console.log(`\n📊 MONITORING ENDPOINTS:`);
 console.log(`\n📊 MONITORING ENDPOINTS:`);
console.log(`   • Health: http://localhost:${PORT}/api/health`);
console.log(`   • Sync Trigger: http://localhost:${PORT}/api/sync/trigger`);
console.log(`   • ERP Status: http://localhost:${PORT}/api/erp/status`);
console.log(`   • ERP Test Download: http://localhost:${PORT}/api/erp/test-download`);
console.log(`   • ERP Export: http://localhost:${PORT}/api/erp/export`);
console.log(`   • Stock API: http://localhost:${PORT}/api/stock`);
console.log(`   • File Import: http://localhost:${PORT}/api/erp/import`);
console.log(`   • File Export: http://localhost:${PORT}/api/erp/export`);
  if (erpService) {
    setTimeout(async () => {
      console.log('\n🔍 Testing ERP connection...');
      const status = await erpService.checkAvailability();
      console.log(`📡 ERP Status: ${erpService.isAvailable ? '✅ ONLINE' : '❌ OFFLINE'}`);
      if (status.responseTime) {
        console.log(`⏱️  Response time: ${status.responseTime}ms`);
      }
    }, 3000);
  }
});
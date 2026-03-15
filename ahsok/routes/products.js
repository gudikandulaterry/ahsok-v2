import express from "express";
import { Product } from "../models/Product.js";
import erpService from "../services/erpService.js";

const router = express.Router();

// ==============================
// 📦 GET all products (WITH FALLBACK LOGIC)
// ==============================
router.get("/", async (req, res) => {
  try {
    console.log("🔄 Fetching products with fallback logic...");

    // Use the new getProductsWithFallback method
    const result = await erpService.getProductsWithFallback();
    
    if (!result.success) {
      // If everything fails, return empty array
      console.log("❌ All data sources failed, returning empty array");
      return res.json([]);
    }

    console.log(`✅ Products fetched from ${result.source}: ${result.count} products`);
    
    // Transform the products to your frontend format
    const transformedProducts = result.data.map(product => {
      // Normalize image path
      let image = product.image || "";
      if (typeof image === "string") {
        image = image.replace(/^data\/?Images\//i, "/Images/");
        image = image.replace(/^data\//i, "/data/");
      }

      // Determine the best ID to use
      let id;
      let productId;
      
      if (result.source === 'erp') {
        // ERP product
        id = product.ID || product.id;
        productId = `ERP-${product.ID || product.productID}`;
      } else {
        // Local product
        id = product._id?.toString() || product.id;
        productId = product.productId || product.productID;
      }

      return {
        id: id,
        productId: productId,
        name: product.name,
        category: product.category || (result.source === 'erp' ? "ERP Products" : "Uncategorized"),
        brand: product.brand || (result.source === 'erp' ? "ERP Brand" : "Unknown"),
        price: product.price,
        description: product.description || `Product: ${product.name}`,
        image: image || (result.source === 'erp' ? "/images/erp-product.png" : "/images/default.png"),
        stock: product.stock || 0,
        rating: product.rating || 4.0,
        source: result.source, // Track source: 'erp' or 'local'
        isERPProduct: result.source === 'erp', // Flag for frontend
        lastStockCheck: product.lastStockCheck || new Date().toISOString(),
        erpProductId: product.ID, // Original ERP UUID if applicable
        currency_code: product.currency_code || 'EUR',
        erpAvailable: result.erpAvailable !== false // ERP availability status
      };
    });

    console.log(`🎯 Returning ${transformedProducts.length} products to frontend`);
    console.log(`📊 Source: ${result.source}, ERP Available: ${result.erpAvailable !== false}`);

    // Log sample products for debugging
    if (transformedProducts.length > 0) {
      console.log("🔍 Sample product in response:", {
        productId: transformedProducts[0].productId,
        name: transformedProducts[0].name,
        source: transformedProducts[0].source,
        stock: transformedProducts[0].stock,
        erpAvailable: transformedProducts[0].erpAvailable
      });
    }

    res.json(transformedProducts);
  } catch (error) {
    console.error("❌ Error in /api/products route:", error);
    res.status(500).json({ error: "Failed to load products" });
  }
});

// ==============================
// 📦 GET single product (WITH FALLBACK LOGIC)
// ==============================
router.get("/:id", async (req, res) => {
  try {
    const productId = req.params.id;
    console.log(`🔍 Looking for product: ${productId}`);

    // Use the new getProductWithFallback method
    const result = await erpService.getProductWithFallback(productId);
    
    if (!result.success) {
      console.log(`❌ Product ${productId} not found in any source`);
      return res.status(404).json({ 
        success: false,
        message: "Product not found", 
        error: result.error 
      });
    }

    console.log(`✅ Found product in ${result.source}: ${result.data.name}`);

    // Transform product to frontend format
    let image = result.data.image || "";
    if (typeof image === "string") {
      image = image.replace(/^data\/?Images\//i, "/Images/");
      image = image.replace(/^data\//i, "/data/");
    }

    const transformedProduct = {
      id: result.data.ID || result.data._id?.toString() || result.data.id,
      productId: result.source === 'erp' ? `ERP-${result.data.ID || result.data.productID}` : 
                (result.data.productId || result.data.productID),
      name: result.data.name,
      category: result.data.category || (result.source === 'erp' ? "ERP Products" : "Uncategorized"),
      brand: result.data.brand || (result.source === 'erp' ? "ERP Brand" : "Unknown"),
      price: result.data.price,
      description: result.data.description || `Product: ${result.data.name}`,
      image: image || (result.source === 'erp' ? "/images/erp-product.png" : "/images/default.png"),
      stock: result.data.stock || 0,
      rating: result.data.rating || 4.0,
      source: result.source,
      isERPProduct: result.source === 'erp',
      lastStockCheck: result.data.lastStockCheck || new Date().toISOString(),
      erpProductId: result.data.ID,
      currency_code: result.data.currency_code || 'EUR',
      erpAvailable: erpService.isAvailable
    };

    res.json({
      success: true,
      data: transformedProduct,
      source: result.source,
      timestamp: result.timestamp
    });
  } catch (error) {
    console.error("❌ Error fetching product:", error);
    res.status(500).json({ 
      success: false,
      message: "Failed to fetch product", 
      error: error.message 
    });
  }
});

// ==============================
// 🆕 GET REAL-TIME STOCK FOR PRODUCT
// ==============================
router.get("/:id/stock", async (req, res) => {
  try {
    const productId = req.params.id;
    console.log(`📡 Getting real-time stock for: ${productId}`);

    let actualProductId = productId;
    
    // Handle ERP product IDs
    if (productId.startsWith('ERP-')) {
      actualProductId = productId.replace('ERP-', '');
    }

    const stockResult = await erpService.getStockLevel(actualProductId);
    
    if (stockResult.success) {
      // Update local database with fresh stock info
      if (stockResult.product) {
        try {
          await Product.syncFromCAP(stockResult.product);
        } catch (syncError) {
          console.log(`⚠️ Could not sync stock to local DB: ${syncError.message}`);
        }
      }
      
      res.json({
        success: true,
        productId: productId,
        actualProductId: stockResult.actualProductId,
        productName: stockResult.productName,
        stock: stockResult.stock,
        timestamp: new Date().toISOString(),
        erpAvailable: erpService.isAvailable
      });
    } else {
      // Try to get stock from local database as fallback
      const localProduct = await Product.findByProductIdentifier(productId);
      const localStock = localProduct?.stock || 0;
      
      res.json({
        success: false,
        productId: productId,
        error: stockResult.error,
        stock: localStock, // Fallback to local stock
        source: 'local', // Indicate this is cached data
        timestamp: new Date().toISOString(),
        erpAvailable: false
      });
    }
  } catch (error) {
    console.error("❌ Error getting stock:", error);
    res.status(500).json({
      success: false,
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// ==============================
// ✅ Add new product to MongoDB (from frontend or ERP sync)
// ==============================
router.post("/", async (req, res) => {
  try {
    console.log("📥 Incoming product data:", req.body);

    const { productId, name, description, price, stock, category, brand, image, source } = req.body;

    // Basic validation
    if (!name || price === undefined) {
      return res.status(400).json({ 
        success: false,
        message: "Name and price are required." 
      });
    }

    // Create new product object using the Product model
    const productData = {
      productId: productId || `WEB-${Date.now()}`, // fallback ID
      name,
      description: description || "",
      price: parseFloat(price),
      stock: stock || 0,
      category: category || "Uncategorized",
      brand: brand || "Generic",
      image: image || "/images/default.png",
      source: source || "webshop", // Track where product came from
      lastSynced: new Date()
    };

    // Ensure productID field is also set (for CAP compatibility)
    if (!productData.productID && productData.productId) {
      productData.productID = productData.productId;
    }

    const newProduct = new Product(productData);

    // Save product to MongoDB
    const savedProduct = await newProduct.save();

    console.log("✅ Product added to MongoDB:", savedProduct.productId);
    
    res.status(201).json({
      success: true,
      data: savedProduct,
      message: "Product added to local database",
      source: 'local'
    });
  } catch (error) {
    console.error("❌ Error adding product:", error);
    res.status(500).json({ 
      success: false,
      message: "Failed to add product", 
      error: error.message 
    });
  }
});

// ==============================
// 🔄 Sync ERP products to MongoDB (manual trigger)
// ==============================
router.post("/sync-erp", async (req, res) => {
  try {
    console.log("🔄 Manual sync: Syncing ERP products to MongoDB...");
    
    const result = await erpService.syncProductsToLocal();
    
    if (result.errorCount > 0) {
      console.log(`⚠️ Sync completed with ${result.errorCount} errors`);
    } else {
      console.log(`✅ Sync completed successfully: ${result.syncedCount} products synced`);
    }
    
    res.json({ 
      success: true, 
      message: `Synced ${result.syncedCount} products from ERP to MongoDB`,
      syncedCount: result.syncedCount,
      errorCount: result.errorCount,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error("❌ Error syncing ERP products:", error);
    res.status(500).json({ 
      success: false, 
      message: "Failed to sync ERP products", 
      error: error.message 
    });
  }
});

// ==============================
// 🆕 GET ERP SERVICE STATUS
// ==============================
router.get("/status/erp", async (req, res) => {
  try {
    const status = await erpService.checkAvailability();
    const serviceStatus = erpService.getServiceStatus();
    
    res.json({
      success: true,
      erp: {
        available: erpService.isAvailable,
        lastChecked: serviceStatus.lastChecked,
        baseURL: serviceStatus.baseURL,
        responseTime: status.responseTime
      },
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ==============================
// 🆕 GET BATCH STOCK LEVELS
// ==============================
router.post("/batch-stock", async (req, res) => {
  try {
    const { productIds } = req.body;
    
    if (!Array.isArray(productIds)) {
      return res.status(400).json({
        success: false,
        error: "productIds must be an array"
      });
    }

    console.log(`📡 Batch stock check for ${productIds.length} products`);
    
    const result = await erpService.getBatchStockLevels(productIds);
    
    // Update local database with fresh stock info
    if (result.success && result.individualResults) {
      for (const stockResult of result.individualResults) {
        if (stockResult.success && stockResult.product) {
          try {
            await Product.syncFromCAP(stockResult.product);
          } catch (syncError) {
            // Silent fail - stock update is best effort
          }
        }
      }
    }
    
    res.json({
      success: result.success,
      stockMap: result.stockMap,
      individualResults: result.individualResults,
      erpAvailable: erpService.isAvailable,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error("❌ Batch stock check failed:", error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ==============================
// 🆕 UPDATE PRODUCT STOCK (for admin)
// ==============================
router.patch("/:id/stock", async (req, res) => {
  try {
    const productId = req.params.id;
    const { stock } = req.body;
    
    if (stock === undefined || stock < 0) {
      return res.status(400).json({
        success: false,
        error: "Valid stock value is required"
      });
    }
    
    // Update in local database
    const updatedProduct = await Product.findOneAndUpdate(
      { 
        $or: [
          { productId: productId },
          { productID: productId },
          { erpID: productId }
        ]
      },
      { 
        stock: stock,
        lastSynced: new Date(),
        source: 'local' // Mark as locally managed
      },
      { new: true }
    );
    
    if (!updatedProduct) {
      return res.status(404).json({
        success: false,
        error: "Product not found"
      });
    }
    
    res.json({
      success: true,
      data: updatedProduct,
      message: "Stock updated in local database"
    });
  } catch (error) {
    console.error("❌ Error updating stock:", error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

export default router;
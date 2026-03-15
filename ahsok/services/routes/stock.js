// routes/stock.js
import express from "express";
import { Product } from "../models/Product.js";
import erpService from "../services/erpService.js";

const router = express.Router();

// ==============================
// 📊 ROOT ROUTE - ADD THIS!
// ==============================
router.get("/", (req, res) => {
  console.log("📊 Stock API root accessed");
  res.json({ 
    success: true,
    message: "Stock Management API",
    version: "1.0",
    endpoints: {
      getStock: "GET /api/stock/product/:id",
      refreshStock: "POST /api/stock/product/:id/refresh",
      lowStock: "GET /api/stock/low-stock",
      summary: "GET /api/stock/summary",
      batchUpdate: "POST /api/stock/batch-update",
      status: "GET /api/stock/status",
      allProducts: "GET /api/stock/all"
    },
    timestamp: new Date().toISOString()
  });
});

// ==============================
// 📊 GET STOCK FOR SPECIFIC PRODUCT
// ==============================
router.get("/product/:id", async (req, res) => {
  try {
    const productId = req.params.id;
    console.log(`📊 Getting stock for product: ${productId}`);
    
    const product = await Product.findOne({
      $or: [
        { productId: productId },
        { erpProductId: productId },
        { _id: productId }
      ]
    });
    
    if (!product) {
      return res.status(404).json({
        success: false,
        error: "Product not found"
      });
    }
    
    let stockData = {
      productId: product.productId,
      name: product.name,
      currentStock: product.stock,
      source: product.stockSource || 'local',
      lastUpdated: product.lastStockSync || product.updatedAt,
      lowStock: product.stock < (product.lowStockThreshold || 5),
      lowStockThreshold: product.lowStockThreshold || 5
    };
    
    // If it's an ERP product, get real-time stock
    if (product.source === 'erp' && erpService && erpService.isAvailable) {
      try {
        const realTimeStock = await erpService.getStockLevel(product.erpProductId || product.productId);
        if (realTimeStock.success) {
          stockData.realTimeStock = realTimeStock.stock;
          stockData.realTime = true;
          stockData.source = 'erp';
          stockData.erpResponseTime = realTimeStock.responseTime;
        }
      } catch (error) {
        console.log(`⚠️ Real-time stock check failed: ${error.message}`);
        // Use cached stock if real-time fails
      }
    }
    
    res.json({
      success: true,
      data: stockData,
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error("❌ Error getting stock:", error);
    res.status(500).json({
      success: false,
      error: "Failed to get stock",
      details: error.message
    });
  }
});

// ==============================
// 🔄 REFRESH STOCK (MANUAL)
// ==============================
router.post("/product/:id/refresh", async (req, res) => {
  try {
    const productId = req.params.id;
    console.log(`🔄 Manually refreshing stock for: ${productId}`);
    
    // Check if ERP service is available
    if (!erpService || !erpService.isAvailable) {
      // Simulate stock update if ERP is not available
      const product = await Product.findOne({
        $or: [
          { productId: productId },
          { erpProductId: productId }
        ]
      });
      
      if (!product) {
        return res.status(404).json({
          success: false,
          error: "Product not found"
        });
      }
      
      // Simulate new stock value
      const newStock = Math.floor(Math.random() * 100) + 1;
      
      product.stock = newStock;
      product.lastStockSync = new Date();
      product.stockSource = 'manual-refresh';
      await product.save();
      
      return res.json({
        success: true,
        message: `Stock refreshed (simulated): ${newStock} units`,
        data: {
          productId: product.productId,
          name: product.name,
          newStock: newStock,
          source: 'simulation'
        },
        timestamp: new Date().toISOString()
      });
    }
    
    // Try to get real ERP stock
    const result = await erpService.syncProductStock(productId);
    
    if (result.success) {
      res.json({
        success: true,
        message: `Stock refreshed: ${result.newStock} units`,
        data: result,
        timestamp: new Date().toISOString()
      });
    } else {
      res.status(500).json({
        success: false,
        error: result.error || "Failed to refresh stock"
      });
    }
    
  } catch (error) {
    console.error("❌ Error refreshing stock:", error);
    res.status(500).json({
      success: false,
      error: "Failed to refresh stock",
      details: error.message
    });
  }
});

// ==============================
// 📊 GET LOW STOCK PRODUCTS
// ==============================
router.get("/low-stock", async (req, res) => {
  try {
    const threshold = parseInt(req.query.threshold) || 5;
    
    const lowStockProducts = await Product.find({
      stock: { $lt: threshold },
      isActive: true
    }).sort({ stock: 1 }).limit(50);
    
    res.json({
      success: true,
      data: {
        threshold: threshold,
        count: lowStockProducts.length,
        products: lowStockProducts.map(p => ({
          id: p._id,
          productId: p.productId,
          name: p.name,
          stock: p.stock,
          source: p.source,
          stockSource: p.stockSource,
          lastStockSync: p.lastStockSync,
          price: p.price
        }))
      },
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error("❌ Error getting low stock:", error);
    res.status(500).json({
      success: false,
      error: "Failed to get low stock products",
      details: error.message
    });
  }
});

// ==============================
// 📊 STOCK SUMMARY
// ==============================
router.get("/summary", async (req, res) => {
  try {
    const totalProducts = await Product.countDocuments({ isActive: true });
    const erpProducts = await Product.countDocuments({ source: 'erp', isActive: true });
    const lowStockCount = await Product.countDocuments({ 
      stock: { $lt: 5 },
      isActive: true 
    });
    const outOfStockCount = await Product.countDocuments({ 
      stock: 0,
      isActive: true 
    });
    
    // Get total stock value
    const stockAggregation = await Product.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: null, totalStock: { $sum: "$stock" } } }
    ]);
    
    const totalStock = stockAggregation[0]?.totalStock || 0;
    
    // Get total inventory value
    const valueAggregation = await Product.aggregate([
      { $match: { isActive: true, stock: { $gt: 0 } } },
      { 
        $project: {
          inventoryValue: { $multiply: ["$price", "$stock"] }
        }
      },
      { $group: { _id: null, totalValue: { $sum: "$inventoryValue" } } }
    ]);
    
    const totalInventoryValue = valueAggregation[0]?.totalValue || 0;
    
    res.json({
      success: true,
      data: {
        totalProducts,
        erpProducts,
        localProducts: totalProducts - erpProducts,
        lowStockCount,
        outOfStockCount,
        totalStock,
        totalInventoryValue: Math.round(totalInventoryValue * 100) / 100,
        timestamp: new Date().toISOString()
      }
    });
    
  } catch (error) {
    console.error("❌ Error getting stock summary:", error);
    res.status(500).json({
      success: false,
      error: "Failed to get stock summary",
      details: error.message
    });
  }
});

// ==============================
// 🆕 BATCH STOCK UPDATE
// ==============================
router.post("/batch-update", async (req, res) => {
  try {
    const { updates } = req.body;
    
    if (!Array.isArray(updates)) {
      return res.status(400).json({
        success: false,
        error: "Updates must be an array"
      });
    }
    
    console.log(`🔄 Batch updating ${updates.length} products`);
    
    const results = [];
    
    for (const update of updates) {
      try {
        const { productId, stock } = update;
        
        if (!productId || stock === undefined) {
          results.push({
            productId,
            success: false,
            error: "Missing productId or stock"
          });
          continue;
        }
        
        const product = await Product.findOneAndUpdate(
          { 
            $or: [
              { productId: productId },
              { erpProductId: productId },
              { _id: productId }
            ]
          },
          { 
            stock: stock,
            lastStockSync: new Date(),
            stockSource: 'manual-update'
          },
          { new: true }
        );
        
        if (product) {
          results.push({
            productId,
            success: true,
            newStock: stock,
            name: product.name,
            source: product.source
          });
        } else {
          results.push({
            productId,
            success: false,
            error: "Product not found"
          });
        }
      } catch (error) {
        results.push({
          productId: update.productId,
          success: false,
          error: error.message
        });
      }
    }
    
    res.json({
      success: true,
      results: results,
      updated: results.filter(r => r.success).length,
      failed: results.filter(r => !r.success).length,
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error("❌ Batch update error:", error);
    res.status(500).json({
      success: false,
      error: "Failed to batch update",
      details: error.message
    });
  }
});

// ==============================
// 📊 GET ALL PRODUCTS STOCK
// ==============================
router.get("/all", async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const skip = (page - 1) * limit;
    
    const products = await Product.find({ isActive: true })
      .skip(skip)
      .limit(limit)
      .sort({ stock: 1, name: 1 });
    
    const total = await Product.countDocuments({ isActive: true });
    
    const stockData = products.map(product => ({
      id: product._id,
      productId: product.productId,
      name: product.name,
      stock: product.stock,
      source: product.source,
      stockSource: product.stockSource,
      lastStockSync: product.lastStockSync,
      price: product.price,
      category: product.category,
      lowStock: product.stock < (product.lowStockThreshold || 5),
      erpProductId: product.erpProductId
    }));
    
    res.json({
      success: true,
      data: {
        products: stockData,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit)
        }
      },
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error("❌ Error getting all stock:", error);
    res.status(500).json({
      success: false,
      error: "Failed to get all stock data",
      details: error.message
    });
  }
});

// ==============================
// 📊 STOCK SYSTEM STATUS
// ==============================
router.get("/status", (req, res) => {
  const erpStatus = erpService ? {
    available: erpService.isAvailable,
    lastChecked: erpService.lastChecked,
    baseURL: erpService.baseURL
  } : {
    available: false,
    error: "ERP service not loaded"
  };
  
  res.json({
    success: true,
    status: "operational",
    erpService: erpStatus,
    autoRefresh: true,
    refreshInterval: "30 seconds",
    lowStockThreshold: 5,
    timestamp: new Date().toISOString()
  });
});

// ==============================
// 🆕 SIMULATE STOCK SYNC
// ==============================
router.post("/simulate-sync", async (req, res) => {
  try {
    const { count = 10 } = req.body;
    
    console.log(`🎮 Simulating stock sync for ${count} products`);
    
    // Get random products
    const products = await Product.aggregate([
      { $match: { isActive: true } },
      { $sample: { size: Math.min(count, 50) } }
    ]);
    
    const results = [];
    
    for (const product of products) {
      // Simulate stock change
      const oldStock = product.stock;
      const newStock = Math.max(0, oldStock + Math.floor(Math.random() * 20) - 10);
      
      await Product.findByIdAndUpdate(product._id, {
        stock: newStock,
        lastStockSync: new Date(),
        stockSource: 'simulated-sync'
      });
      
      results.push({
        productId: product.productId,
        name: product.name,
        oldStock,
        newStock,
        change: newStock - oldStock
      });
    }
    
    res.json({
      success: true,
      message: `Simulated stock sync for ${results.length} products`,
      results: results,
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    console.error("❌ Error simulating sync:", error);
    res.status(500).json({
      success: false,
      error: "Failed to simulate stock sync",
      details: error.message
    });
  }
});

// ==============================
// 🆕 EXPORT STOCK DATA
// ==============================
router.get("/export", async (req, res) => {
  try {
    const format = req.query.format || 'json';
    
    const products = await Product.find({ isActive: true })
      .select('productId name stock price category source lastStockSync')
      .sort({ stock: 1 });
    
    if (format === 'csv') {
      // Convert to CSV
      const headers = ['Product ID', 'Name', 'Stock', 'Price', 'Category', 'Source', 'Last Updated'];
      const csvRows = [headers.join(',')];
      
      products.forEach(product => {
        const row = [
          product.productId,
          `"${product.name}"`,
          product.stock,
          product.price,
          product.category,
          product.source,
          new Date(product.lastStockSync).toISOString()
        ];
        csvRows.push(row.join(','));
      });
      
      const csv = csvRows.join('\n');
      
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename=stock-export.csv');
      res.send(csv);
      
    } else {
      // Return JSON
      res.json({
        success: true,
        format: 'json',
        count: products.length,
        data: products,
        timestamp: new Date().toISOString()
      });
    }
    
  } catch (error) {
    console.error("❌ Error exporting stock:", error);
    res.status(500).json({
      success: false,
      error: "Failed to export stock data",
      details: error.message
    });
  }
});

export default router;
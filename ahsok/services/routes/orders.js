import express from "express";
import { Order } from "../models/order.js";
import { Customer } from "../models/customer.js";
import { Product } from "../models/Product.js";
import erpService from "../services/erpService.js";

const router = express.Router();
const { v4: uuidv4 } = require('uuid');

// ==============================
// 📋 GET ALL ORDERS (WITH ERP STATUS)
// ==============================
router.get("/", async (req, res) => {
  try {
    console.log('📋 Getting all orders from MongoDB');
    const orders = await Order.find({ isActive: true }).sort({ createdAt: -1 });
    
    console.log(`✅ Total orders found: ${orders.length}`);
    
    const erpSyncedOrders = orders.filter(order => order.erpSyncStatus === 'success');
    const pendingSyncOrders = orders.filter(order => order.erpSyncStatus === 'pending' || order.erpSyncStatus === 'pending_sync');
    
    console.log(`🏢 ERP-synced orders: ${erpSyncedOrders.length}`);
    console.log(`⏳ Pending/failed ERP sync: ${pendingSyncOrders.length}`);
    
    return res.json({
      success: true,
      data: orders,
      count: orders.length,
      erpSynced: erpSyncedOrders.length,
      pendingSync: pendingSyncOrders.length,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    console.error("❌ Error fetching orders:", err);
    res.status(500).json({ 
      success: false,
      error: "Server error", 
      details: err.message 
    });
  }
});

// ==============================
// 📋 GET ORDERS FOR SPECIFIC CUSTOMER
// ==============================
router.get("/customer/:customerId", async (req, res) => {
  try {
    console.log('📋 Getting orders for customer:', req.params.customerId);
    
    let orders = await Order.find({ 
      $or: [
        { customer: req.params.customerId },
        { customer_ID: req.params.customerId }
      ],
      isActive: true
    }).sort({ createdAt: -1 });
    
    console.log(`✅ Orders found: ${orders.length}`);
    
    return res.json({
      success: true,
      data: orders,
      count: orders.length,
      customerId: req.params.customerId,
      timestamp: new Date().toISOString()
    });
    
  } catch (err) {
    console.error("❌ Error fetching customer orders:", err);
    res.status(500).json({ 
      success: false,
      error: "Server error", 
      details: err.message
    });
  }
});

// ==============================
// 🛒 CREATE NEW ORDER (WITH ERP FALLBACK) - SIMPLIFIED VERSION
// ==============================
router.post("/", async (req, res) => {
  try {
    console.log('🛒 Received order from frontend');
    
    const orderData = req.body;

    // Validate required fields
    if (!orderData.customer || !orderData.items || !orderData.totalAmount) {
      return res.status(400).json({ 
        success: false,
        error: "Missing required fields: customer, items, or totalAmount" 
      });
    }

    // Validate customer exists
    const customer = await Customer.findById(orderData.customer.id);
    if (!customer) {
      return res.status(404).json({ 
        success: false,
        error: "Customer not found" 
      });
    }

    console.log(`📦 Processing ${orderData.items.length} order items...`);

    // Generate orderId
    const orderId = generateOrderId();
   // ⭐ ADD HERE — generate correlationId

    const correlationId = uuidv4();
    console.log("DEBUG correlationId:", correlationId);


    
    // Process items
    const processedItems = orderData.items.map(item => ({
      productId: item.productId || item.productID || 'unknown',
      name: item.name || 'Unknown Product',
      price: item.price || 0,
      quantity: item.quantity || 1,
      isERPProduct: item.isERPProduct || (item.productId && item.productId.startsWith('ERP-')),
    }));

    // Check if order has ERP products
    const hasERPProducts = processedItems.some(item => item.isERPProduct);
    console.log(`🏢 Order has ERP products: ${hasERPProducts}`);
    
    // Prepare order data
    const orderPayload = {
      correlationId: correlationId,
      customer: orderData.customer,
      customer_ID: orderData.customer.id,
      customerName: orderData.customer.name || `${customer.firstName || ''} ${customer.lastName || ''}`.trim(),
      customerEmail: orderData.customer.email || customer.email || '',
      items: processedItems,
      totalAmount: orderData.totalAmount,
      shippingAddress: orderData.shippingAddress || customer.address || 'Not specified',
      paymentMethod: orderData.paymentMethod || 'credit_card',
      orderDate: new Date(),
      orderId: orderId,
      status: hasERPProducts ? 'pending_sync' : 'pending',
      currency_code: orderData.currency || 'EUR',
      notes: orderData.notes || ''
    };

    console.log('📤 Order payload prepared');
        // ⭐ OPTIONAL: publish to RabbitMQ here if your lab requires it
     await publishOrderToRabbitMQ(orderPayload);


    
    // Use ERP service with fallback logic
    console.log('🔄 Processing order with ERP fallback logic...');
    
    const erpResult = await erpService.createOrderWithFallback(orderPayload);

    if (!erpResult.success) {
      console.error('❌ Order creation failed:', erpResult.error);
      return res.status(500).json({
        success: false,
        error: erpResult.error || 'Order creation failed'
      });
    }

    console.log('✅ Order created successfully');

    // Clear customer's cart
    try {
      await Customer.findByIdAndUpdate(orderData.customer.id, {
        $set: { cart: [] }
      });
      console.log('✅ Cart cleared for customer');
    } catch (cartError) {
      console.log('⚠️ Could not clear cart, but order was created:', cartError.message);
    }
    
    // Prepare response
    const responseData = {
      success: true,
      orderId: erpResult.data._id,
      orderID: erpResult.data.orderId,
      erpOrderId: erpResult.erpOrderId,
      erpSyncAttempted: hasERPProducts,
      erpStatus: erpResult.data.erpSyncStatus,
      source: erpResult.source,
      erpAvailable: erpResult.erpAvailable,
      message: erpResult.message,
      data: erpResult.data,
      timestamp: new Date().toISOString(),
      // ⭐ Return correlationId to frontend too
      correlationId: correlationId,

    };
    
    res.json(responseData);
    
  } catch (error) {
    console.error('💥 Order creation error:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// ==============================
// 📄 GET SINGLE ORDER BY ID
// ==============================
router.get("/:id", async (req, res) => {
  try {
    const order = await Order.findByOrderIdentifier(req.params.id);
    
    if (!order) {
      return res.status(404).json({ 
        success: false,
        message: "Order not found" 
      });
    }

    console.log(`📄 Found order: ${order._id}, ERP: ${order.erpOrderId || 'No'}`);
    
    res.json({
      success: true,
      data: order,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error("❌ Error fetching order:", error);
    res.status(500).json({ 
      success: false,
      message: "Failed to fetch order",
      error: error.message 
    });
  }
});

// ==============================
// 🔄 UPDATE ORDER STATUS
// ==============================
router.patch("/:id/status", async (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ['pending', 'processing', 'shipped', 'delivered', 'cancelled', 'pending_sync'];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({ 
        success: false,
        message: "Invalid status. Must be one of: " + validStatuses.join(', ') 
      });
    }

    const order = await Order.findByOrderIdentifier(req.params.id);
    if (!order) {
      return res.status(404).json({ 
        success: false,
        message: "Order not found" 
      });
    }

    const updatedOrder = await order.updateStatus(status, `Status updated to ${status}`);
    
    console.log(`🔄 Order ${order._id} status updated to: ${status}`);

    res.json({
      success: true,
      data: updatedOrder,
      message: `Order status updated to ${status}`,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error("❌ Error updating order status:", error);
    res.status(500).json({ 
      success: false,
      message: "Failed to update order status",
      error: error.message 
    });
  }
});

// ==============================
// 🏢 GET ORDERS BY ERP SYNC STATUS
// ==============================
router.get("/erp/sync-status/:status", async (req, res) => {
  try {
    const { status } = req.params;
    const validStatuses = ['pending', 'pending_sync', 'success', 'failed'];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({ 
        success: false,
        message: "Invalid ERP sync status" 
      });
    }

    let query = { erpSyncStatus: status, isActive: true };
    
    if (status === 'pending_sync') {
      query = { 
        $or: [
          { erpSyncStatus: 'pending_sync' },
          { erpSyncStatus: 'pending' }
        ],
        isActive: true 
      };
    }

    const orders = await Order.find(query).sort({ createdAt: -1 });
    
    console.log(`🏢 Found ${orders.length} orders with ERP sync status: ${status}`);
    
    res.json({
      success: true,
      count: orders.length,
      status: status,
      data: orders,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error("❌ Error fetching orders by ERP status:", error);
    res.status(500).json({ 
      success: false,
      message: "Failed to fetch orders",
      error: error.message 
    });
  }
});

// ==============================
// 🔄 RETRY ERP SYNC FOR FAILED ORDERS
// ==============================
router.post("/:id/retry-erp-sync", async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    
    if (!order) {
      return res.status(404).json({ 
        success: false,
        message: "Order not found" 
      });
    }

    if (!(order.erpSyncStatus === 'failed' || order.erpSyncStatus === 'pending' || order.erpSyncStatus === 'pending_sync')) {
      return res.status(400).json({ 
        success: false,
        message: "ERP sync can only be retried for failed or pending syncs" 
      });
    }

    console.log(`🔄 Retrying ERP sync for order: ${order._id}`);

    // Check if order can be synced
    if (!order.canSync()) {
      return res.status(400).json({ 
        success: false,
        message: "Order cannot be synced (too many attempts or invalid status)" 
      });
    }

    const erpOrderData = {
      customer_ID: order.customer?._id?.toString(),
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      orderDate: order.orderDate?.toISOString().split('T')[0] || new Date().toISOString().split('T')[0],
      totalAmount: order.totalAmount,
      currency: order.currency_code || 'EUR',
      shippingAddress: order.shippingAddress || 'Not specified',
      items: order.items.map(item => ({
        productId: item.productId,
        name: item.name,
        quantity: item.quantity,
        price: item.price,
      }))
    };

    let erpResult;
    try {
      erpResult = await erpService.createOrder(erpOrderData);
      
      // Mark as synced
      await order.markAsSynced(erpResult.ID || erpResult.id, { source: 'erp' });
      
      console.log(`✅ ERP sync retry successful: ${erpResult.ID || erpResult.id}`);

      res.json({
        success: true,
        data: order,
        erpOrderId: erpResult.ID || erpResult.id,
        message: 'ERP sync completed successfully',
        timestamp: new Date().toISOString()
      });

    } catch (error) {
      // Record failure
      await order.recordSyncFailure(error.message);
      
      console.error("❌ ERP sync retry failed:", error.message);
      
      res.status(500).json({ 
        success: false,
        message: "ERP sync retry failed", 
        error: error.message,
        timestamp: new Date().toISOString()
      });
    }

  } catch (error) {
    console.error("❌ Error in retry ERP sync:", error);
    res.status(500).json({ 
      success: false,
      message: "Failed to retry ERP sync", 
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// ==============================
// 🔄 MANUAL ERP SYNC ENDPOINT - SIMPLIFIED
// ==============================
router.post("/:id/sync-erp", async (req, res) => {
  try {
    const orderId = req.params.id;
    console.log(`🔄 Manual ERP sync for order: ${orderId}`);

    const order = await Order.findById(orderId);
    if (!order) {
      return res.status(404).json({ 
        success: false, 
        error: 'Order not found' 
      });
    }

    if (!order.canSync()) {
      return res.status(400).json({ 
        success: false, 
        error: 'Order cannot be synced (already synced or too many attempts)' 
      });
    }

    console.log(`📦 Manual sync for order: ${order.orderId}`);

    const syncResult = await erpService.syncPendingOrders(1);
    
    if (!syncResult.success) {
      return res.status(500).json({
        success: false,
        error: syncResult.error || 'Manual sync failed',
        timestamp: new Date().toISOString()
      });
    }

    const updatedOrder = await Order.findById(orderId);
    
    if (syncResult.syncedCount > 0) {
      console.log(`✅ Manual ERP sync successful for order ${order.orderId}`);
      
      res.json({
        success: true,
        message: 'Order synced successfully with ERP',
        erpOrderId: updatedOrder.erpOrderId,
        orderId: orderId,
        erpStatus: updatedOrder.erpSyncStatus,
        data: updatedOrder,
        timestamp: new Date().toISOString()
      });
    } else {
      console.log(`⚠️ Manual ERP sync did not process order ${order.orderId}`);
      
      res.json({
        success: true,
        message: 'Order was not processed (may have been synced already or cannot be synced)',
        erpStatus: updatedOrder.erpSyncStatus,
        data: updatedOrder,
        timestamp: new Date().toISOString()
      });
    }

  } catch (error) {
    console.error('💥 Manual ERP sync error:', error);
    
    res.status(500).json({
      success: false,
      error: 'Failed to sync order with ERP',
      details: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// ==============================
// 📊 ORDER STATISTICS
// ==============================
router.get("/stats/summary", async (req, res) => {
  try {
    const totalOrders = await Order.countDocuments({ isActive: true });
    const erpSyncedOrders = await Order.countDocuments({ 
      erpSyncStatus: 'success',
      isActive: true 
    });
    const erpFailedOrders = await Order.countDocuments({ 
      erpSyncStatus: 'failed',
      isActive: true 
    });
    const pendingSyncOrders = await Order.countDocuments({ 
      $or: [
        { erpSyncStatus: 'pending' },
        { erpSyncStatus: 'pending_sync' }
      ],
      isActive: true 
    });
    
    const totalRevenueResult = await Order.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: null, total: { $sum: "$totalAmount" } } }
    ]);
    const totalRevenue = totalRevenueResult[0]?.total || 0;

    const erpRevenueResult = await Order.aggregate([
      { 
        $match: { 
          erpSyncStatus: 'success',
          isActive: true 
        } 
      },
      { $group: { _id: null, total: { $sum: "$totalAmount" } } }
    ]);
    const erpRevenue = erpRevenueResult[0]?.total || 0;

    res.json({
      success: true,
      data: {
        totalOrders,
        erpSyncedOrders,
        erpFailedOrders,
        pendingSyncOrders,
        totalRevenue,
        erpRevenue,
        erpSyncRate: totalOrders > 0 ? (erpSyncedOrders / totalOrders * 100).toFixed(2) + '%' : '0%'
      },
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error("❌ Error fetching order stats:", error);
    res.status(500).json({ 
      success: false,
      message: "Failed to fetch order statistics",
      error: error.message 
    });
  }
});

// ==============================
// 🆕 GET ERP SYNC STATUS
// ==============================
router.get("/sync/status", async (req, res) => {
  try {
    const erpStatus = await erpService.checkAvailability();
    
    const pendingSyncCount = await Order.countDocuments({
      $or: [
        { erpSyncStatus: 'pending' },
        { erpSyncStatus: 'pending_sync' }
      ],
      isActive: true,
      syncAttempts: { $lt: 5 }
    });
    
    const failedSyncCount = await Order.countDocuments({
      erpSyncStatus: 'failed',
      isActive: true,
      syncAttempts: { $gte: 5 }
    });
    
    res.json({
      success: true,
      data: {
        erpAvailable: erpService.isAvailable,
        erpResponseTime: erpStatus.responseTime,
        pendingSyncCount: pendingSyncCount,
        failedSyncCount: failedSyncCount,
        timestamp: new Date().toISOString()
      }
    });
  } catch (error) {
    console.error("❌ Error getting sync status:", error);
    res.status(500).json({
      success: false,
      error: 'Failed to get sync status',
      details: error.message
    });
  }
});

// ==============================
// 🆕 TRIGGER ORDER SYNC (MANUAL)
// ==============================
router.post("/sync/trigger", async (req, res) => {
  try {
    const { limit } = req.body;
    
    console.log(`🔄 Triggering manual order sync (limit: ${limit || 5})`);
    
    const syncResult = await erpService.syncPendingOrders(limit || 5);
    
    res.json({
      success: syncResult.success,
      message: syncResult.message,
      syncedCount: syncResult.syncedCount,
      failedCount: syncResult.failedCount,
      totalProcessed: syncResult.totalProcessed,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error("❌ Error triggering sync:", error);
    res.status(500).json({
      success: false,
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// ==============================
// 🧪 TEST ROUTE
// ==============================
router.get("/test", async (req, res) => {
  try {
    console.log('🧪 Testing orders route...');
    const count = await Order.countDocuments({ isActive: true });
    const erpCount = await Order.countDocuments({ 
      erpSyncStatus: 'success',
      isActive: true 
    });
    
    const erpStatus = await erpService.checkAvailability();
    
    res.json({ 
      success: true,
      message: 'Orders route is working',
      data: {
        totalOrders: count,
        erpSyncedOrders: erpCount,
        erpService: 'Available',
        erpAvailable: erpService.isAvailable,
        erpResponseTime: erpStatus.responseTime,
        timestamp: new Date().toISOString()
      }
    });
  } catch (err) {
    console.error('❌ Test route error:', err);
    res.status(500).json({ 
      success: false,
      error: 'Test failed', 
      details: err.message 
    });
  }
});

// ==============================
// 🛠️ HELPER FUNCTIONS
// ==============================
function generateOrderId() {
  return 'ORD-' + Date.now() + '-' + Math.random().toString(36).substring(2, 10);
}

export default router;
import mongoose from "mongoose";

const orderItemSchema = new mongoose.Schema(
  {
    productId: {
      type: String,
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    price: {
      type: Number,
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    isERPProduct: {
      type: Boolean,
      default: false,
    }
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    customer: {
      type: mongoose.Schema.Types.Mixed,
      ref: "Customer",
    },
    customerName: {
      type: String,
      required: true,
    },
    customerEmail: {
      type: String,
      required: true,
    },
    customer_ID: {  // ✅ For CAP compatibility (with underscore)
      type: String,
    },
    orderId: {
      type: String,
      index: true
    },
    items: [orderItemSchema],
    totalAmount: {
      type: Number,
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "processing", "shipped", "delivered", "cancelled", "pending_sync","new"],
      default: "pending",
    },
    shippingAddress: {
      type: String,
    },
    paymentMethod: {
      type: String,
    },
    paymentStatus: {
      type: String,
      enum: ['pending', 'completed', 'failed', 'refunded'],
      default: 'pending'
    },
    orderDate: {
      type: Date,
      default: Date.now,
    },
    erpOrderId: {
      type: String,
      default: null,
      index: true
    },
    erpSyncStatus: {
      type: String,
      enum: ["pending", "success", "failed"],
      default: "pending",
    },
    erpSyncError: {
      type: String,
      default: null,
    },
    erpSyncTime: {
      type: Date,
      default: null,
    },
    syncedWithERP: {
      type: Boolean,
      default: false,
      index: true
    },
    syncAttempts: {
      type: Number,
      default: 0
    },
    notes: {
      type: String,
      default: ''
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  { timestamps: true }
);

// ✅ Pre-save to generate orderId
orderSchema.pre('save', function(next) {
  if (!this.orderId) {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 10);
    this.orderId = `ORD-${timestamp}-${random}`;
  }
  
  // Set customer_ID for CAP
  if (this.customer && !this.customer_ID) {
    this.customer_ID = this.customer._id?.toString() || 'GUEST';
  }
  
  next();
});

// ✅ Static method: Get pending sync orders
orderSchema.statics.getPendingSyncOrders = function(limit = 10) {
  return this.find({
    syncedWithERP: false,
    isActive: true,
    syncAttempts: { $lt: 5 }
  })
  .sort({ createdAt: 1 })
  .limit(limit);
};

// ✅ Static method: Find by any order identifier
orderSchema.statics.findByOrderIdentifier = function(identifier) {
  return this.findOne({
    $or: [
      { orderId: identifier },
      { _id: identifier },
      { erpOrderId: identifier }
    ],
    isActive: true
  });
};

// ✅ Static method: Find orders by customer
orderSchema.statics.findByCustomer = function(customerId, limit = 50) {
  return this.find({
    $or: [
      { customer_ID: customerId },
      { 'customer._id': customerId },
      { 'customer.customerId': customerId }
    ],
    isActive: true
  })
  .sort({ orderDate: -1 })
  .limit(limit);
};

// ✅ Method: Convert to CAP format PROPERLY
orderSchema.methods.toCAPFormat = function() {
  return {
    customer_ID: this.customer_ID || this.customer?._id?.toString() || 'GUEST',
    orderDate: this.orderDate.toISOString().split('T')[0],
    orderAmount: this.totalAmount, // ✅ Use orderAmount for CAP (not totalAmount)
    currency_code: 'EUR', // Default currency
    orderStatus_status: 10 // ✅ Use integer 10 for "new" status
    // Note: shippingAddress is NOT included (not in CAP Orders entity)
    // Note: customerName and customerEmail are NOT included (they come from Customers entity via customer_ID)
  };
};

// ✅ Method: Mark order as synced with ERP
orderSchema.methods.markAsSynced = function(erpOrderId, syncData = {}) {
  this.syncedWithERP = true;
  this.erpOrderId = erpOrderId;
  this.erpSyncStatus = 'success';
  this.erpSyncTime = new Date();
  this.syncDate = new Date();
  this.syncAttempts = 0;
  this.erpSyncError = null;
  
  // Update status if it was pending sync
  if (this.status === 'pending_sync') {
    this.status = 'pending';
  }
  
  // Store additional sync data
  if (syncData.source) {
    this.source = syncData.source;
  }
  
  return this.save();
};

// ✅ Method: Record sync failure (MISSING METHOD - ADDED)
orderSchema.methods.recordSyncFailure = function(errorMessage) {
  this.syncAttempts += 1;
  this.erpSyncStatus = 'failed';
  this.erpSyncError = errorMessage.substring(0, 500); // Limit error length
  this.erpSyncTime = new Date();
  
  // If too many failures, mark for manual review
  if (this.syncAttempts >= 5) {
    this.notes = this.notes ? `${this.notes}\n[SYNC FAILED x5] ${errorMessage}` : `[SYNC FAILED x5] ${errorMessage}`;
  }
  
  return this.save();
};

// ✅ Method: Update order status
orderSchema.methods.updateStatus = function(newStatus, notes = '') {
  this.status = newStatus;
  
  if (notes) {
    this.notes = this.notes ? `${this.notes}\n${notes}` : notes;
  }
  
  return this.save();
};

// ✅ Method: Check if order can be synced
orderSchema.methods.canSync = function() {
  return (
    !this.syncedWithERP &&
    this.isActive &&
    this.syncAttempts < 5 &&
    !['Cancelled', 'Delivered'].includes(this.status)
  );
};

// ✅ Virtual property for display
orderSchema.virtual('displayId').get(function() {
  return this.erpOrderId || this.orderId;
});

// ✅ Virtual property for formatted date
orderSchema.virtual('formattedDate').get(function() {
  return this.orderDate.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
});

// Set virtuals to be included in JSON output
orderSchema.set('toJSON', { virtuals: true });
orderSchema.set('toObject', { virtuals: true });

// Indexes for better query performance
orderSchema.index({ orderId: 1 });
orderSchema.index({ customer_ID: 1 });
orderSchema.index({ customerEmail: 1 });
orderSchema.index({ status: 1 });
orderSchema.index({ orderDate: -1 });
orderSchema.index({ syncedWithERP: 1 });
orderSchema.index({ erpSyncStatus: 1 });
orderSchema.index({ createdAt: 1 });
orderSchema.index({ 'customer._id': 1 });

// Check if model already exists before creating
const Order = mongoose.models.Order || mongoose.model("Order", orderSchema);

export { Order };
export default Order;
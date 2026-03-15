import mongoose from "mongoose";

const productSchema = new mongoose.Schema({
  productId: { 
    type: String,  
    required: true,
    unique: true,
    index: true
  },
  name: { 
    type: String, 
    required: true 
  },
  category: { 
    type: String, 
    default: "Uncategorized" 
  },
  brand: { 
    type: String, 
    default: "Unknown" 
  },
  price: { 
    type: Number, 
    required: true,
    min: 0
  },
  description: { 
    type: String, 
    default: "" 
  },
  image: { 
    type: String, 
    default: "/Images/placeholder.jpg" 
  },
  stock: { 
    type: Number, 
    default: 0,
    min: 0 
  },
  rating: { 
    type: Number, 
    default: 0,
    min: 0,
    max: 5 
  },
  currency_code: { 
    type: String, 
    default: 'EUR' 
  },
  lastSynced: { 
    type: Date,
    default: null
  },
  source: { 
    type: String, 
    enum: ['erp', 'local'], 
    default: 'local' 
  },
  isActive: {
    type: Boolean,
    default: true
  },
  // ✅ ADD THIS FIELD
  erpProductId: {
    type: String,
    default: null,
    index: true
  },
  // ✅ ADD THIS FIELD
  isERPProduct: {
    type: Boolean,
    default: false
  },
  lastStockSync: {
    type: Date,
    default: null
  },
  stockSource: {
    type: String,
    enum: ['erp', 'local'],
    default: 'local'
  },
  lowStockThreshold: {
    type: Number,
    default: 5
  }
}, {
  timestamps: true
});

// ✅ ADDED: Static method to sync product from CAP/ERP - FIXED VERSION
productSchema.statics.syncFromERP = async function(erpProduct) {
  try {
    console.log(`🔄 Syncing ERP product:`, erpProduct);
    
    // Try multiple possible ID fields from ERP
    const productId = erpProduct.productID || erpProduct.productId || erpProduct.ID || erpProduct.id;
    
    if (!productId) {
      console.error('❌ No product ID found in ERP product:', erpProduct);
      return {
        success: false,
        error: 'No product ID found',
        product: null
      };
    }

    // Find or create product based on ERP product ID
    const query = { 
      $or: [
        { erpProductId: productId },
        { productId: productId },
        { productID: productId }  // Add this line
      ]
    };
    
    const update = {
      productId: productId,
      productID: erpProduct.productID || productId, // Store both
      erpProductId: erpProduct.ID || erpProduct.id || productId,
      name: erpProduct.name || erpProduct.productName || 'Unknown Product',
      description: erpProduct.description || '',
      price: erpProduct.price || erpProduct.unitPrice || 0,
      category: erpProduct.category || '',
      stock: erpProduct.stock || erpProduct.quantity || 0,
      brand: erpProduct.brand || 'Unknown',
      image: erpProduct.image || '/Images/placeholder.jpg',
      currency_code: erpProduct.currency_code || 'EUR',
      isERPProduct: true,
      source: 'erp',
      lastSynced: new Date(),
      isActive: true
    };
    
    const options = {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true
    };

    // Execute the update
    const product = await this.findOneAndUpdate(query, update, options);
    
    console.log(`✅ Product synced from ERP: ${product.name} (ID: ${productId})`);
    
    return {
      success: true,
      product: product,
      action: product.$isNew ? 'created' : 'updated'
    };
  } catch (error) {
    console.error('❌ Error syncing product from ERP:', error.message);
    console.error('ERP Product data:', erpProduct);
    return {
      success: false,
      error: error.message,
      product: null
    };
  }
};

// ✅ ADDED: Static method to get ERP products
productSchema.statics.getERPProducts = async function() {
  return this.find({
    source: 'erp',
    isActive: true
  }).sort({ createdAt: -1 });
};

// ✅ ADDED: Static method to update stock for ERP product
productSchema.statics.updateERPStock = async function(productId, newStock) {
  try {
    const product = await this.findOneAndUpdate(
      { 
        $or: [
          { erpProductId: productId },
          { productId: productId }
        ],
        source: 'erp'
      },
      {
        stock: newStock,
        lastSynced: new Date()
      },
      {
        new: true
      }
    );
    
    if (!product) {
      return {
        success: false,
        error: 'ERP product not found'
      };
    }
    
    return {
      success: true,
      product: product
    };
  } catch (error) {
    console.error('❌ Error updating ERP stock:', error.message);
    return {
      success: false,
      error: error.message
    };
  }
};

// ✅ ADDED: Method to convert to CAP format - IMPROVED
productSchema.methods.toCAPFormat = function() {
  return {
    ID: this.erpProductId || this._id.toString(),
    productID: this.productID || this.productId,
    name: this.name,
    description: this.description,
    price: this.price,
    currency_code: this.currency_code || 'EUR',
    stock: this.stock || 0,
    category: this.category || '',
    brand: this.brand || '',
    image: this.image || '/Images/placeholder.jpg',
    rating: this.rating || 0,
    source: this.source || 'local',
    lastSynced: this.lastSynced || this.updatedAt,
    createdAt: this.createdAt,
    modifiedAt: this.updatedAt
  };
};

// ✅ FIX: Check if model already exists before creating it
const Product = mongoose.models.Product || mongoose.model("Product", productSchema);

export { Product };
export default Product;
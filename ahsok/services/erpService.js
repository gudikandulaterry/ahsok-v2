// services/erpService.js - FIXED WITH ITEMS IN ORDER CREATION
import axios from 'axios';
import Product from '../models/Product.js';
import Order from '../models/order.js';

class ERPService {
  constructor() {
    this.baseURL = process.env.ERP_SERVICE_URL || 'http://localhost:4004/odata/v4/simple-erp';
    this.username = process.env.ERP_USERNAME || 'alice';
    this.password = process.env.ERP_PASSWORD || 'alice';
    
    // ERP availability tracking
    this.isAvailable = false;
    this.lastChecked = null;
    this.checkInterval = 10000;
    
    // Sync configuration
    this.maxRetries = 3;
    this.retryDelay = 1000;
    this.timeout = 10000;
    
    // Product mapping
    this.productMapping = {
      '1': '0d785839-a5d9-428e-9a9b-15b4e4895e12',
      '2': '67d85897-dd5a-49b3-bf5c-64df5342b5c2'
    };
    
    // Create axios instance with basic auth
    this.api = axios.create({
      baseURL: this.baseURL,
      auth: {
        username: this.username,
        password: this.password
      },
      timeout: this.timeout
    });

    console.log(`🔧 ERP Service configured for: ${this.baseURL}`);
    
    // Start availability monitoring
    this.startAvailabilityMonitoring();
  }

  // Health check method
  async healthCheck() {
    try {
      console.log('🏥 Running health check for ERP service...');
      const startTime = Date.now();
      
      // Check if we can connect to ERP
      const response = await this.api.get('/Products?$top=1', {
        timeout: 5000,
        validateStatus: (status) => status < 500 // Accept any status under 500 as "reachable"
      });
      
      const responseTime = Date.now() - startTime;
      
      console.log(`✅ ERP health check: ${response.status} (${responseTime}ms)`);
      
      return {
        healthy: true,
        responseTime: responseTime,
        status: response.status,
        message: `ERP service is reachable (${responseTime}ms)`,
        timestamp: new Date().toISOString()
      };
      
    } catch (error) {
      console.log(`❌ ERP health check failed: ${error.message}`);
      return {
        healthy: false,
        responseTime: null,
        status: 'error',
        message: error.message || 'ERP service is not reachable',
        timestamp: new Date().toISOString()
      };
    }
  }

  // Start monitoring ERP availability
  startAvailabilityMonitoring() {
    this.checkAvailability();
    setInterval(() => {
      this.checkAvailability();
    }, this.checkInterval);
  }

  // Check ERP availability
  async checkAvailability() {
    try {
      console.log('🔍 Checking ERP service availability...');
      const startTime = Date.now();
      
      const response = await this.api.get('/Products?$top=1', {
        timeout: 5000,
        validateStatus: (status) => status === 200
      });
      
      const responseTime = Date.now() - startTime;
      this.isAvailable = true;
      this.lastChecked = new Date();
      
      console.log(`✅ ERP service is AVAILABLE (${responseTime}ms)`);
      return {
        available: true,
        responseTime,
        timestamp: this.lastChecked.toISOString()
      };
    } catch (error) {
      this.isAvailable = false;
      this.lastChecked = new Date();
      
      console.log(`❌ ERP service is OFFLINE: ${error.code || error.message}`);
      return {
        available: false,
        error: error.code || error.message,
        timestamp: this.lastChecked.toISOString()
      };
    }
  }

  // Get products with fallback to local DB - FIXED
  async getProductsWithFallback() {
    try {
      const status = await this.checkAvailability();
      
      if (this.isAvailable) {
        try {
          console.log('📦 Fetching products from ERP...');
          const response = await this.api.get('/Products');
          const erpProducts = response.data.value || [];
          
          console.log(`✅ Retrieved ${erpProducts.length} products from ERP`);
          
          // Sync products to local DB
          const syncResult = await this.syncProductsToLocal(erpProducts);
          console.log(`✅ Synced ${syncResult.syncedCount || 0} products to local DB`);
          
          return {
            success: true,
            data: erpProducts,
            source: 'erp',
            count: erpProducts.length,
            timestamp: new Date().toISOString()
          };
        } catch (erpError) {
          console.log('ERP fetch failed, falling back to local DB:', erpError.message);
        }
      }
      
      // Fallback to local DB
      const localProducts = await Product.find({ isActive: true });
      const transformedProducts = localProducts.map(product => ({
        ID: product.erpID || product._id,
        productID: product.productId || product.productID,
        name: product.name,
        description: product.description,
        price: product.price,
        currency_code: product.currency_code || 'EUR',
        stock: product.stock,
        category: product.category,
        brand: product.brand,
        image: product.image,
        rating: product.rating,
        source: product.source || 'local',
        lastSynced: product.lastSynced
      }));
      
      console.log(`📦 Serving ${transformedProducts.length} products from local DB`);
      
      return {
        success: true,
        data: transformedProducts,
        source: 'local',
        count: transformedProducts.length,
        erpAvailable: false,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      console.error('Error in getProductsWithFallback:', error);
      return {
        success: false,
        data: [],
        source: 'none',
        error: error.message,
        timestamp: new Date().toISOString()
      };
    }
  }

  // Sync ERP products to local database - FIXED
  async syncProductsToLocal(erpProducts) {
    try {
      // If erpProducts is not provided, fetch them
      let productsToSync = erpProducts;
      
      if (!productsToSync) {
        console.log('🔄 No products provided, fetching from ERP first...');
        try {
          const response = await this.api.get('/Products');
          productsToSync = response.data.value || [];
          console.log(`✅ Fetched ${productsToSync.length} products from ERP`);
        } catch (fetchError) {
          console.error('❌ Failed to fetch products from ERP:', fetchError.message);
          return { syncedCount: 0, errorCount: 0, error: fetchError.message };
        }
      }
      
      if (!Array.isArray(productsToSync)) {
        console.error('❌ Invalid products data:', productsToSync);
        return { syncedCount: 0, errorCount: 0, error: 'Invalid products data' };
      }
      
      console.log(`🔄 Syncing ${productsToSync.length} products to local DB...`);
      
      let syncedCount = 0;
      let errorCount = 0;
      
      for (const erpProduct of productsToSync) {
        try {
          // Check if Product model has syncFromERP method
          if (typeof Product.syncFromERP !== 'function') {
            console.error('❌ Product.syncFromERP is not a function');
            errorCount++;
            continue;
          }
          
          const syncResult = await Product.syncFromERP(erpProduct);
          if (syncResult && syncResult.success) {
            syncedCount++;
            console.log(`✅ Synced product: ${erpProduct.name || erpProduct.productID}`);
          } else {
            errorCount++;
            console.error(`❌ Failed to sync product ${erpProduct.productID}:`, syncResult?.error || 'Unknown error');
          }
        } catch (syncError) {
          errorCount++;
          console.error(`❌ Error syncing product ${erpProduct.productID}:`, syncError.message);
        }
      }
      
      console.log(`✅ Product sync completed: ${syncedCount} synced, ${errorCount} errors`);
      return { syncedCount, errorCount };
    } catch (error) {
      console.error('❌ Error syncing products to local DB:', error.message);
      return { syncedCount: 0, errorCount: 0, error: error.message };
    }
  }

  // Get single product with fallback
  async getProductWithFallback(productIdentifier) {
    try {
      await this.checkAvailability();
      
      if (this.isAvailable) {
        try {
          const erpProduct = await this.getProductById(productIdentifier);
          await Product.syncFromERP(erpProduct);
          return {
            success: true,
            data: erpProduct,
            source: 'erp',
            timestamp: new Date().toISOString()
          };
        } catch (erpError) {
          console.log('ERP product fetch failed, trying local DB:', erpError.message);
        }
      }
      
      const localProduct = await Product.findOne({
        $or: [
          { productId: productIdentifier },
          { erpProductId: productIdentifier }
        ],
        isActive: true
      });
      
      if (!localProduct) {
        return {
          success: false,
          error: 'Product not found in local database',
          source: 'local',
          timestamp: new Date().toISOString()
        };
      }
      
      return {
        success: true,
        data: localProduct,
        source: 'local',
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      console.error('Error in getProductWithFallback:', error);
      return {
        success: false,
        error: error.message,
        source: 'none',
        timestamp: new Date().toISOString()
      };
    }
  }

  // ✅ NEW: Create or update customer in CAP
  async createOrUpdateCustomer(customerData) {
    try {
      console.log('👤 Creating/updating customer in CAP...');
      
      const customerPayload = {
        name: customerData.name || 'Guest Customer',
        email: customerData.email || '',
        street: customerData.street || customerData.shippingAddress || '',
        houseNumber: customerData.houseNumber || '',
        city: customerData.city || '',
        postalCode: customerData.postalCode || '',
        country_code: customerData.country_code || 'US'
      };
      
      console.log('📤 Customer payload:', JSON.stringify(customerPayload, null, 2));
      
      const response = await this.api.post('/Customers', customerPayload);
      
      console.log(`✅ Customer created in CAP: ${response.data.ID}`);
      
      return {
        success: true,
        customerId: response.data.ID,
        data: response.data,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      console.error('❌ Error creating customer in CAP:', error.message);
      
      // If customer already exists, try to find them
      if (error.response?.status === 409) {
        console.log('Customer may already exist, trying to find by email...');
        try {
          const customers = await this.getCustomers();
          const existingCustomer = customers.find(c => c.email === customerData.email);
          
          if (existingCustomer) {
            return {
              success: true,
              customerId: existingCustomer.ID,
              data: existingCustomer,
              exists: true,
              timestamp: new Date().toISOString()
            };
          }
        } catch (findError) {
          console.error('Error finding existing customer:', findError.message);
        }
      }
      
      return {
        success: false,
        error: error.message,
        details: error.response?.data
      };
    }
  }

  // Create order with fallback (ERP first, then local queue)
  async createOrderWithFallback(orderData) {
    try {
      console.log('📝 Creating order with fallback logic...');
      
      await this.checkAvailability();
      
      let orderSource = 'local';
      let erpOrderId = null;
      let message = 'Order saved locally';
      let erpCustomerId = null;
      
      if (this.isAvailable) {
        try {
          console.log('🔄 Trying to create order in ERP...');
          
          // ✅ STEP 1: First ensure customer exists in CAP
          console.log('👤 Ensuring customer exists in CAP...');
          const customerResult = await this.createOrUpdateCustomer({
            name: orderData.customerName || orderData.customer?.name || 'Guest Customer',
            email: orderData.customerEmail || orderData.customer?.email || '',
            street: orderData.shippingAddress || '',
            city: orderData.city || '',
            country_code: orderData.country_code || 'US'
          });
          
          if (!customerResult.success) {
            console.log('⚠️ Customer creation failed, but continuing with order...');
          } else {
            erpCustomerId = customerResult.customerId;
            console.log(`✅ Using customer ID in CAP: ${erpCustomerId}`);
          }
          
          // ✅ STEP 2: Create order in ERP with correct customer ID
          const erpOrderData = this.convertToERPFormat(orderData, erpCustomerId);
          const erpResult = await this.createPurchaseOrder(erpOrderData);
          
          if (erpResult.success) {
            orderSource = 'erp';
            erpOrderId = erpResult.orderId;
            message = 'Order created in ERP system';
            console.log(`✅ Order created in ERP: ${erpOrderId}`);
          } else {
            console.log('ERP order creation failed, saving locally:', erpResult.error);
          }
        } catch (erpError) {
          console.log('ERP order creation failed with exception:', erpError.message);
        }
      } else {
        console.log('ERP is offline, saving order locally for sync');
      }
      
      // Create order in local database
      const order = new Order({
        ...orderData,
        orderID: orderData.orderID || `ORD-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        source: orderSource,
        syncedWithERP: orderSource === 'erp',
        erpOrderId: erpOrderId,
        erpSyncStatus: orderSource === 'erp' ? 'success' : 'pending',
        erpSyncTime: orderSource === 'erp' ? new Date() : null,
        syncDate: orderSource === 'erp' ? new Date() : null,
        status: orderSource === 'erp' ? 'new' : 'pending_sync',
        // Store the ERP customer ID if available
        erpCustomerId: erpCustomerId
      });
      
      await order.save();
      
      return {
        success: true,
        data: order,
        message: message,
        source: orderSource,
        erpOrderId: erpOrderId,
        erpCustomerId: erpCustomerId,
        erpAvailable: this.isAvailable,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      console.error('Error in createOrderWithFallback:', error);
      return {
        success: false,
        error: error.message,
        source: 'none',
        timestamp: new Date().toISOString()
      };
    }
  }

  // ✅ FIXED: Convert local order format to ERP format with CORRECT CAP FIELDS
  convertToERPFormat(orderData, erpCustomerId = null) {
    console.log('🔄 Converting order to ERP format...');
    
    // According to CAP metadata, Orders entity has these fields:
    // - customer_ID (required, Edm.Guid)
    // - orderDate (required, Edm.Date)
    // - orderAmount (Edm.Decimal)
    // - currency_code (Edm.String)
    // - orderStatus_status (Edm.Int32, default 10)
    
    // Get customer ID - use provided erpCustomerId or fallback
    const customer_ID = erpCustomerId || 
                      orderData.customer_ID || 
                      '00000000-0000-0000-0000-000000000000'; // Default GUID
    
    // Get order amount
    const orderAmount = orderData.totalAmount || orderData.orderAmount || 0;
    
    // Format date correctly (YYYY-MM-DD)
    const orderDate = orderData.orderDate?.toISOString().split('T')[0] || 
                     new Date().toISOString().split('T')[0];
    
    // Prepare items array
    const items = (orderData.items || []).map(item => {
      let productId = item.productId || item.productID;
      
      // Convert numeric IDs to UUIDs if needed
      if (typeof productId === 'string' && !productId.includes('-') && this.productMapping[productId]) {
        const mappedId = this.productMapping[productId];
        console.log(`🔄 Converted product ID ${productId} to UUID: ${mappedId}`);
        productId = mappedId;
      }
      
      return {
        product_ID: productId,
        quantity: item.quantity || 1,
        itemAmount: item.price * item.quantity || 0,
        currency_code: orderData.currency_code || 'EUR'
      };
    });
    
    // ✅ CORRECT: Create order payload according to CAP metadata
    const result = {
      customer_ID: customer_ID,
      orderDate: orderDate,
      orderAmount: orderAmount,
      currency_code: orderData.currency_code || orderData.currency || 'EUR',
      orderStatus_status: orderData.orderStatus_status || 10, // Default to 10 (new)
      // ✅ CRITICAL FIX: Include items in the order creation
      items: items
    };
    
    console.log('✅ Final ERP order format:', JSON.stringify(result, null, 2));
    
    return result;
  }

  // Sync pending orders to ERP
  async syncPendingOrders(limit = 5) {
    try {
      console.log('🔄 Syncing pending orders to ERP...');
      
      await this.checkAvailability();
      if (!this.isAvailable) {
        return {
          success: false,
          message: 'ERP is offline, cannot sync orders',
          syncedCount: 0
        };
      }
      
      const pendingOrders = await Order.find({
        $or: [
          { erpSyncStatus: 'pending' },
          { erpSyncStatus: 'pending_sync' }
        ],
        isActive: true,
        syncAttempts: { $lt: 5 }
      }).limit(limit);
      
      if (pendingOrders.length === 0) {
        return {
          success: true,
          message: 'No pending orders to sync',
          syncedCount: 0
        };
      }
      
      console.log(`🔄 Found ${pendingOrders.length} pending orders to sync`);
      
      let syncedCount = 0;
      let failedCount = 0;
      
      for (const order of pendingOrders) {
        try {
          if (order.syncAttempts >= 5) {
            console.log(`⏭️ Skipping order ${order.orderID} - too many attempts`);
            continue;
          }
          
          console.log(`📤 Syncing order ${order.orderID} to ERP...`);
          
          // First ensure customer exists in CAP
          let erpCustomerId = order.erpCustomerId;
          if (!erpCustomerId) {
            console.log('👤 Customer not in CAP, creating...');
            const customerResult = await this.createOrUpdateCustomer({
              name: order.customerName || '',
              email: order.customerEmail || '',
              street: order.shippingAddress || '',
              city: '',
              country_code: 'US'
            });
            
            if (customerResult.success) {
              erpCustomerId = customerResult.customerId;
              // Update order with ERP customer ID
              order.erpCustomerId = erpCustomerId;
              await order.save();
            }
          }
          
          const erpOrderData = this.convertToERPFormat(order, erpCustomerId);
          const erpResult = await this.createPurchaseOrder(erpOrderData);
          
          if (erpResult.success) {
            await order.markAsSynced(erpResult.orderId, { source: 'erp' });
            syncedCount++;
            console.log(`✅ Order ${order.orderID} synced to ERP: ${erpResult.orderId}`);
          } else {
            await order.recordSyncFailure(erpResult.error || 'ERP order creation failed');
            failedCount++;
            console.log(`❌ Failed to sync order ${order.orderID}:`, erpResult.error);
          }
        } catch (syncError) {
          failedCount++;
          await order.recordSyncFailure(syncError.message);
          console.error(`❌ Error syncing order ${order.orderID}:`, syncError.message);
        }
      }
      
      return {
        success: true,
        syncedCount,
        failedCount,
        totalProcessed: pendingOrders.length,
        message: `Synced ${syncedCount} orders, ${failedCount} failed`
      };
    } catch (error) {
      console.error('Error in syncPendingOrders:', error);
      return {
        success: false,
        error: error.message,
        syncedCount: 0
      };
    }
  }

  // ✅ FIXED: Create purchase order WITH ITEMS INCLUDED
  async createPurchaseOrder(orderData, retryCount = 0) {
    try {
      console.log('📡 RPC Call: Creating purchase order in ERP');

      // ✅ FIXED: Create order WITH items in the initial payload
      // The CAP service expects items to be included in the order creation
      
      // Prepare items array - ensure it's never undefined
      const items = (orderData.items || []).map(item => ({
        product_ID: item.product_ID || item.productId,
        quantity: item.quantity || 1,
        itemAmount: item.itemAmount || item.lineTotal || (item.quantity * (item.price || 0)),
        currency_code: item.currency_code || orderData.currency_code || 'EUR'
      }));

      // Create order payload WITH items
      const erpPayload = {
        customer_ID: orderData.customer_ID || '00000000-0000-0000-0000-000000000000',
        orderDate: orderData.orderDate || new Date().toISOString().split('T')[0],
        orderAmount: orderData.orderAmount || orderData.totalAmount || 0,
        currency_code: orderData.currency_code || orderData.currency || 'EUR',
        orderStatus_status: orderData.orderStatus_status || 10,
        // ✅ CRITICAL: Include items in the order creation
        items: items
      };

      console.log('📦 Sending to ERP:', JSON.stringify(erpPayload, null, 2));

      const response = await this.api.post('/Orders', erpPayload);
      
      console.log(`✅ Order created in CAP: ${response.data.ID || response.data.id}`);
      
      return {
        success: true,
        orderId: response.data.ID || response.data.id,
        erpData: response.data,
        timestamp: new Date().toISOString()
      };
      
    } catch (error) {
      console.error('❌ RPC Failed:', error.message);
      
      if (error.response) {
        console.error('❌ Status:', error.response.status);
        console.error('❌ Data:', JSON.stringify(error.response.data, null, 2));
      }
      
      if (this.shouldRetry(error) && retryCount < this.maxRetries) {
        console.log(`🔄 Retrying...`);
        await this.delay(this.retryDelay * (retryCount + 1));
        return this.createPurchaseOrder(orderData, retryCount + 1);
      }

      return {
        success: false,
        error: this.getErrorMessage(error),
        details: error.response?.data || null
      };
    }
  }

  // Get real-time stock level for a product
  async getStockLevel(productId, retryCount = 0) {
    try {
      console.log(`📡 RPC Call: Getting stock for product ${productId}`);
      
      if (!productId) {
        console.error('❌ Product ID is undefined or null');
        return {
          success: false,
          stock: 0,
          error: 'Product ID is undefined'
        };
      }
      
      let actualProductId = productId;
      
      if (typeof productId === 'string' && !productId.includes('-') && this.productMapping[productId]) {
        actualProductId = this.productMapping[productId];
        console.log(`🔍 Converted numeric ID ${productId} to UUID: ${actualProductId}`);
      } else {
        console.log(`🔍 Using product ID as-is: ${actualProductId}`);
      }
      
      const response = await this.api.get(`/Products('${actualProductId}')`);
      const stock = response.data?.stock || 0;
      const productName = response.data?.name || 'Unknown';
      
      console.log(`✅ RPC Response: ${productName} stock = ${stock}`);
      
      return {
        success: true,
        stock: stock,
        product: response.data,
        productName: productName,
        actualProductId: actualProductId
      };
    } catch (error) {
      console.error(`❌ RPC Failed: Stock check for ${productId}`, error.message);
      
      if (this.shouldRetry(error) && retryCount < this.maxRetries) {
        console.log(`🔄 Retrying stock check (${retryCount + 1}/${this.maxRetries})...`);
        await this.delay(this.retryDelay * (retryCount + 1));
        return this.getStockLevel(productId, retryCount + 1);
      }

      return {
        success: false,
        stock: 0,
        error: this.getErrorMessage(error),
        isTransient: this.isTransientError(error)
      };
    }
  }

  // 🔄 Sync stock for a single product
  async syncProductStock(productId) {
    try {
      console.log(`📊 Syncing stock for product: ${productId}`);
      
      const stockResult = await this.getStockLevel(productId);
      
      if (stockResult.success) {
        const updateResult = await Product.updateOne(
          { 
            $or: [
              { erpProductId: productId },
              { productId: productId }
            ],
            source: 'erp'
          },
          {
            stock: stockResult.stock,
            lastStockSync: new Date(),
            stockSource: 'erp'
          }
        );
        
        return {
          success: true,
          oldStock: null, // You might want to track this
          newStock: stockResult.stock,
          productName: stockResult.productName
        };
      }
      
      return {
        success: false,
        error: stockResult.error
      };
    } catch (error) {
      console.error(`❌ Stock sync failed for ${productId}:`, error.message);
      return {
        success: false,
        error: error.message
      };
    }
  }

  // 🔄 Sync stock for all ERP products
  async syncAllERPStocks() {
    try {
      console.log('📊 Syncing stock for all ERP products...');
      
      const erpProducts = await Product.find({ 
        source: 'erp',
        isActive: true 
      });
      
      console.log(`📊 Found ${erpProducts.length} ERP products to sync`);
      
      let syncedCount = 0;
      let failedCount = 0;
      const results = [];
      
      for (const product of erpProducts) {
        const result = await this.syncProductStock(product.erpProductId || product.productId);
        results.push({
          productId: product.productId,
          name: product.name,
          ...result
        });
        
        if (result.success) {
          syncedCount++;
        } else {
          failedCount++;
        }
      }
      
      console.log(`✅ Stock sync completed: ${syncedCount} successful, ${failedCount} failed`);
      
      return {
        success: true,
        syncedCount,
        failedCount,
        results
      };
    } catch (error) {
      console.error('❌ Batch stock sync failed:', error.message);
      return {
        success: false,
        error: error.message
      };
    }
  }

  // 🔄 Quick sync for low stock items
  async syncLowStockItems() {
    try {
      console.log('⚡ Quick syncing low stock items...');
      
      const lowStockProducts = await Product.find({
        source: 'erp',
        stock: { $lt: 5 }, // Products with less than 5 in stock
        isActive: true
      }).limit(10); // Limit to 10 products
      
      console.log(`⚡ Found ${lowStockProducts.length} low stock items`);
      
      let updatedCount = 0;
      
      for (const product of lowStockProducts) {
        const result = await this.syncProductStock(product.erpProductId || product.productId);
        if (result.success) {
          updatedCount++;
          console.log(`⚡ Updated stock for ${product.name}: ${result.newStock}`);
        }
      }
      
      return {
        success: true,
        updatedCount,
        totalChecked: lowStockProducts.length
      };
    } catch (error) {
      console.error('❌ Quick stock sync failed:', error.message);
      return {
        success: false,
        error: error.message
      };
    }
  }

  // EXISTING METHODS
  async getProducts() {
    try {
      console.log('📦 Fetching products from ERP...');
      const response = await this.api.get('/Products');
      const products = response.data.value || [];
      console.log(`✅ Successfully fetched ${products.length} products from ERP`);
      return products;
    } catch (error) {
      console.error('❌ Error fetching products from ERP:', error.message);
      throw new Error(`Failed to fetch products from ERP: ${error.message}`);
    }
  }

  async getProductById(productId) {
    try {
      if (!productId) {
        throw new Error('Product ID is undefined');
      }
      
      let actualProductId = productId;
      if (typeof productId === 'string' && !productId.includes('-') && this.productMapping[productId]) {
        actualProductId = this.productMapping[productId];
      }
      
      const response = await this.api.get(`/Products('${actualProductId}')`);
      return response.data;
    } catch (error) {
      console.error('Error fetching product from ERP:', error.message);
      throw new Error(`Failed to fetch product ${productId} from ERP`);
    }
  }

  async createOrder(orderData) {
    return this.createPurchaseOrder(orderData);
  }

  async getCustomers() {
    try {
      const response = await this.api.get('/Customers');
      return response.data.value;
    } catch (error) {
      console.error('Error fetching customers from ERP:', error.message);
      throw new Error('Failed to fetch customers from ERP');
    }
  }

  // UTILITY METHODS
  shouldRetry(error) {
    return !error.response || 
           error.response.status >= 500 ||
           error.code === 'ECONNABORTED' ||
           error.code === 'ENETUNREACH';
  }

  isTransientError(error) {
    return this.shouldRetry(error);
  }

  getErrorMessage(error) {
    if (error.response?.data?.error?.message) {
      return error.response.data.error.message;
    }
    return error.message || 'Unknown ERP error';
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  getProductMapping() {
    return this.productMapping;
  }

  isUUID(id) {
    return id && typeof id === 'string' && id.includes('-') && id.length > 10;
  }

  extractProductId(item) {
    return item.productId || item.productID;
  }
}

// Export as default
export default new ERPService();
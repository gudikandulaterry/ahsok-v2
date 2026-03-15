import express from "express";
import { Customer } from "../models/customer.js";
import axios from "axios";

const router = express.Router();

// GET cart items for a customer
router.get("/:customerId", async (req, res) => {
  try {
    console.log('🛒 Getting cart for customer:', req.params.customerId);

    // Find customer by MongoDB _id
    const customer = await Customer.findById(req.params.customerId);

    if (!customer) {
      console.log('❌ Customer not found');
      return res.json([]);
    }

    console.log('✅ Returning cart items:', customer.cart?.length || 0);
    
    // Log ERP products in cart
    const erpItems = customer.cart?.filter(item => item.isERPProduct) || [];
    if (erpItems.length > 0) {
      console.log(`🏢 ERP products in cart: ${erpItems.length}`);
      erpItems.forEach(item => {
        console.log(`   - ${item.name} (${item.productId})`);
      });
    }

    return res.json(customer.cart || []);
  } catch (err) {
    console.error('❌ Error getting cart:', err);
    res.status(500).json({ error: "Server error" });
  }
});

// POST /add - add a product to a customer's cart (FIXED VERSION)
router.post("/add", async (req, res) => {
  console.log('🛒 Add to cart request:', req.body);
  
  const { customerId, productId, quantity = 1 } = req.body;

  if (!customerId || !productId) {
    console.log('❌ Missing customerId or productId');
    return res.status(400).json({ 
      success: false,
      error: "Missing customerId or productId" 
    });
  }

  try {
    // Find customer by MongoDB _id
    const customer = await Customer.findById(customerId);

    if (!customer) {
      console.log('❌ Customer not found:', customerId);
      return res.status(404).json({ 
        success: false,
        error: "Customer not found" 
      });
    }

    console.log('✅ Found customer:', customer.name);
    
    // Initialize cart if doesn't exist
    if (!customer.cart) {
      customer.cart = [];
    }

    // Check if product already exists in cart
    const existingIndex = customer.cart.findIndex(
      item => String(item.productId) === String(productId)
    );

    let productName = 'Unknown Product';
    let productPrice = 0;
    let productImage = '/images/default-product.png';
    let isERPProduct = false;

    // Only fetch product details if it's a new item
    if (existingIndex === -1) {
      try {
        console.log('🔄 Fetching product details from API...');
        const productsResponse = await axios.get(`http://localhost:5000/api/products`);
        const allProducts = productsResponse.data;
        
        const fullProduct = allProducts.find(p => 
          String(p.id) === String(productId) || 
          String(p._id) === String(productId) ||
          String(p.productId) === String(productId)
        );
        
        if (fullProduct) {
          productName = fullProduct.name || 'Unknown Product';
          productPrice = fullProduct.price || 0;
          productImage = fullProduct.image || '/images/default-product.png';
          isERPProduct = fullProduct.source === 'erp' || productId.startsWith('ERP-');
          console.log(`✅ Found product details: ${productName} - $${productPrice}`);
        } else {
          console.log('⚠️ Could not find product details, using defaults');
          // Check if it's an ERP product by ID pattern
          isERPProduct = productId.startsWith('ERP-') || productId.length > 20;
          if (isERPProduct) {
            productName = `ERP Product`;
            productImage = '/images/erp-product.png';
          }
        }
      } catch (apiError) {
        console.error('❌ Failed to fetch product details:', apiError.message);
        // Continue with default values
        isERPProduct = productId.startsWith('ERP-') || productId.length > 20;
        if (isERPProduct) {
          productName = `ERP Product`;
          productImage = '/images/erp-product.png';
        }
      }

      // Create cart item for new product
      const cartItem = {
        productId: productId,
        name: productName,
        price: productPrice,
        image: productImage,
        quantity: quantity,
        isERPProduct: isERPProduct
      };

      console.log(`📦 Adding new product to cart:`, {
        name: cartItem.name,
        price: cartItem.price,
        quantity: cartItem.quantity,
        isERP: cartItem.isERPProduct
      });

      // Add new product if it doesn't exist
      customer.cart.push(cartItem);
      console.log(`🆕 Added new product to cart: ${cartItem.name}`);
    } else {
      // Update quantity if product exists
      customer.cart[existingIndex].quantity += quantity;
      console.log(`📈 Updated existing product quantity to: ${customer.cart[existingIndex].quantity}`);
    }

    // Save the updated cart to MongoDB
    await customer.save();
    
    console.log('✅ Cart saved successfully. Total items:', customer.cart.length);
    
    // Log cart summary
    const totalERPItems = customer.cart.filter(item => item.isERPProduct).length;
    const totalRegularItems = customer.cart.filter(item => !item.isERPProduct).length;
    
    console.log(`📊 Cart Summary: ${totalERPItems} ERP products, ${totalRegularItems} regular products`);
    
    return res.json({ 
      success: true,
      cart: customer.cart,
      message: 'Product added to cart successfully'
    });
    
  } catch (err) {
    console.error('❌ Error adding to cart:', err);
    console.error('Error details:', err.message);
    console.error('Error stack:', err.stack);
    
    res.status(500).json({ 
      success: false,
      error: "Server error",
      details: err.message 
    });
  }
});

// POST /add-with-validation - enhanced version with stock validation
router.post("/add-with-validation", async (req, res) => {
  try {
    console.log('🛒 Add to cart with validation:', req.body);
    const { customerId, productId, quantity = 1 } = req.body;

    if (!customerId || !productId) {
      return res.status(400).json({ 
        success: false,
        error: "Missing customerId or productId" 
      });
    }

    const customer = await Customer.findById(customerId);
    if (!customer) {
      return res.status(404).json({ 
        success: false,
        error: 'Customer not found' 
      });
    }

    // For ERP products, check stock availability
    const isERPProduct = productId.startsWith('ERP-') || productId.length > 20;
    if (isERPProduct) {
      try {
        console.log('🏢 Checking ERP stock for product:', productId);
        const erpProductId = productId.replace('ERP-', '');
        const stockResponse = await axios.get(`http://localhost:5000/api/erp/stock/${erpProductId}`);
        const stockData = stockResponse.data;
        
        if (stockData.success && stockData.stockLevel < quantity) {
          return res.status(400).json({ 
            success: false,
            error: `Only ${stockData.stockLevel} items available in stock`,
            stockLevel: stockData.stockLevel
          });
        }
        console.log(`✅ ERP stock check passed: ${stockData.stockLevel} available`);
      } catch (stockError) {
        console.error('⚠️ ERP stock check failed, proceeding anyway:', stockError.message);
        // Continue even if stock check fails
      }
    }

    // Use the same add logic but call it directly
    const cartData = { customerId, productId, quantity };
    
    // Find customer
    const cartCustomer = await Customer.findById(customerId);
    if (!cartCustomer.cart) {
      cartCustomer.cart = [];
    }

    // Check if product exists
    const existingIndex = cartCustomer.cart.findIndex(
      item => String(item.productId) === String(productId)
    );

    let productName = 'Unknown Product';
    let productPrice = 0;
    let productImage = '/images/default-product.png';

    if (existingIndex === -1) {
      // Fetch product details for new item
      try {
        const productsResponse = await axios.get(`http://localhost:5000/api/products`);
        const allProducts = productsResponse.data;
        const fullProduct = allProducts.find(p => 
          String(p.id) === String(productId) || 
          String(p._id) === String(productId)
        );
        
        if (fullProduct) {
          productName = fullProduct.name || 'Unknown Product';
          productPrice = fullProduct.price || 0;
          productImage = fullProduct.image || '/images/default-product.png';
        }
      } catch (error) {
        console.error('Failed to fetch product details:', error.message);
      }

      // Add new item
      cartCustomer.cart.push({
        productId: productId,
        name: productName,
        price: productPrice,
        image: productImage,
        quantity: quantity,
        isERPProduct: isERPProduct
      });
    } else {
      // Update existing item
      cartCustomer.cart[existingIndex].quantity += quantity;
    }

    await cartCustomer.save();
    
    return res.json({ 
      success: true,
      cart: cartCustomer.cart,
      message: 'Product added to cart successfully'
    });

  } catch (error) {
    console.error('❌ Failed to add to cart with validation:', error);
    res.status(500).json({ 
      success: false,
      error: 'Failed to add to cart' 
    });
  }
});

// PUT /:customerId/update - update entire cart
router.put("/:customerId/update", async (req, res) => {
  console.log('🛒 Updating entire cart for customer:', req.params.customerId);
  const { cart } = req.body;

  if (!Array.isArray(cart)) {
    return res.status(400).json({ 
      success: false,
      error: "Cart must be an array" 
    });
  }

  try {
    // Find customer by MongoDB _id
    const customer = await Customer.findById(req.params.customerId);

    if (!customer) {
      console.log('❌ Customer not found');
      return res.status(404).json({ 
        success: false,
        error: "Customer not found" 
      });
    }

    // Validate and ensure all cart items have complete information
    const validatedCart = await Promise.all(cart.map(async (item) => {
      const isERP = item.productId.startsWith('ERP-') || item.productId.length > 20;
      
      // Use existing item data or fetch if missing
      let finalName = item.name;
      let finalPrice = item.price;
      let finalImage = item.image;
      
      if (!item.name || !item.price) {
        try {
          const productsResponse = await axios.get(`http://localhost:5000/api/products`);
          const allProducts = productsResponse.data;
          const product = allProducts.find(p => 
            String(p.id) === String(item.productId) || 
            String(p._id) === String(item.productId)
          );
          
          if (product) {
            finalName = product.name || finalName;
            finalPrice = product.price || finalPrice;
            finalImage = product.image || finalImage;
          }
        } catch (error) {
          console.log('⚠️ Could not update product details');
        }
      }

      return {
        productId: item.productId || item.id,
        name: finalName || (isERP ? `ERP Product` : 'Unknown Product'),
        price: finalPrice || 0,
        image: finalImage || (isERP ? '/images/erp-product.png' : '/images/default-product.png'),
        quantity: item.quantity || 1,
        isERPProduct: isERP
      };
    }));

    // Update the entire cart with validated data
    customer.cart = validatedCart;
    await customer.save();

    const erpCount = validatedCart.filter(item => item.isERPProduct).length;
    console.log(`✅ Cart updated successfully. ${validatedCart.length} items (${erpCount} ERP products)`);
    
    return res.json({ 
      success: true,
      cart: customer.cart,
      message: `Cart updated with ${validatedCart.length} items`
    });
    
  } catch (err) {
    console.error('❌ Error updating cart:', err);
    res.status(500).json({ 
      success: false,
      error: "Server error" 
    });
  }
});

// DELETE /:customerId/clear - clear entire cart
router.delete("/:customerId/clear", async (req, res) => {
  console.log('🛒 Clearing cart for customer:', req.params.customerId);

  try {
    // Find customer by MongoDB _id
    const customer = await Customer.findById(req.params.customerId);

    if (!customer) {
      console.log('❌ Customer not found');
      return res.status(404).json({ 
        success: false,
        error: "Customer not found" 
      });
    }

    // Log what we're clearing
    const erpCount = customer.cart?.filter(item => item.isERPProduct).length || 0;
    console.log(`🗑️ Clearing ${customer.cart?.length || 0} items (${erpCount} ERP products)`);

    // Clear the cart
    customer.cart = [];
    await customer.save();

    console.log('✅ Cart cleared successfully');
    return res.json({ 
      success: true,
      message: "Cart cleared successfully" 
    });
  } catch (err) {
    console.error('❌ Error clearing cart:', err);
    res.status(500).json({ 
      success: false,
      error: "Server error" 
    });
  }
});

// DELETE /:customerId/item/:productId - remove specific item from cart
router.delete("/:customerId/item/:productId", async (req, res) => {
  const { customerId, productId } = req.params;
  console.log(`🗑️ Removing item from cart: ${productId} for customer: ${customerId}`);

  try {
    const customer = await Customer.findById(customerId);
    if (!customer) {
      return res.status(404).json({ 
        success: false,
        error: "Customer not found" 
      });
    }

    const initialLength = customer.cart.length;
    customer.cart = customer.cart.filter(item => String(item.productId) !== String(productId));
    
    if (customer.cart.length === initialLength) {
      console.log('⚠️ Product not found in cart');
      return res.status(404).json({ 
        success: false,
        error: "Product not found in cart" 
      });
    }

    await customer.save();
    
    console.log(`✅ Product removed from cart. Remaining items: ${customer.cart.length}`);
    return res.json({ 
      success: true,
      cart: customer.cart,
      message: "Product removed from cart"
    });
    
  } catch (err) {
    console.error('❌ Error removing item from cart:', err);
    res.status(500).json({ 
      success: false,
      error: "Server error" 
    });
  }
});

export default router;
import { get, post, put } from "./api.js";

const customer = JSON.parse(localStorage.getItem("customer"));
if (!customer) {
  alert("Please login first");
  window.location.href = "login.html";
}

const cartDiv = document.getElementById("cartItems");
const checkoutBtn = document.getElementById("checkoutBtn");
const emptyCartMessage = document.getElementById("emptyCartMessage");
const checkoutSection = document.getElementById("checkoutSection");

// 🆕 ERP Stock Validation Functions
async function validateCartWithERP(cartItems) {
  console.log("🔄 Validating cart items with ERP system...");
  
  const validatedCart = [];
  
  for (const item of cartItems) {
    try {
      // Get real-time stock level from ERP
      const stockResponse = await get(`/api/erp/stock/${item.productId}`);
      
      validatedCart.push({
        ...item,
        maxQuantity: stockResponse.stockLevel,
        canOrder: stockResponse.stockLevel >= item.quantity,
        currentStock: stockResponse.stockLevel,
        lastStockCheck: stockResponse.timestamp
      });
    } catch (error) {
      console.error(`❌ Failed to validate product ${item.productId}:`, error);
      // If ERP is unavailable, allow proceeding but show warning
      validatedCart.push({
        ...item,
        maxQuantity: item.quantity,
        canOrder: true,
        stockCheckFailed: true
      });
    }
  }
  
  return validatedCart;
}

// 🆕 Show warning message
function showWarning(message) {
  let warningDiv = document.getElementById('cart-warning');
  if (!warningDiv) {
    warningDiv = document.createElement('div');
    warningDiv.id = 'cart-warning';
    warningDiv.className = 'warning-message';
    document.querySelector('.cart-container')?.prepend(warningDiv);
  }
  warningDiv.textContent = message;
  warningDiv.style.display = 'block';
}

// 🆕 Hide warning message
function hideWarning() {
  const warningDiv = document.getElementById('cart-warning');
  if (warningDiv) {
    warningDiv.style.display = 'none';
  }
}

async function loadCart() {
  try {
    // Use your MongoDB route to get cart
    const cartItems = await get(`cart/${customer.id}`);
    
    if (!cartItems || cartItems.length === 0) {
      if (emptyCartMessage) emptyCartMessage.classList.remove("hidden");
      if (checkoutSection) checkoutSection.classList.add("hidden");
      cartDiv.innerHTML = "<p>Your cart is empty</p>";
      hideWarning();
      return [];
    }

    if (emptyCartMessage) emptyCartMessage.classList.add("hidden");
    if (checkoutSection) checkoutSection.classList.remove("hidden");

    // 🆕 Validate cart with ERP system
    console.log("📦 Validating cart stock with ERP...");
    const validatedCart = await validateCartWithERP(cartItems);
    
    let total = 0;
    const cartHTML = validatedCart.map(item => {
      const itemTotal = item.price * item.quantity;
      total += itemTotal;
      
      // 🆕 Stock status indicators
      const stockStatusClass = item.stockCheckFailed ? 'stock-unknown' : 
                             item.canOrder ? 'stock-in-stock' : 'stock-out-of-stock';
      
      const stockStatusText = item.stockCheckFailed ? 
        '⚠️ Stock check unavailable' : 
        item.canOrder ? 
          `${item.currentStock} in stock` : 
          `Only ${item.currentStock} available`;
      
      return `
        <div class="cart-item ${!item.canOrder ? 'out-of-stock' : ''}" data-product-id="${item.productId}">
          <img src="${item.image || ''}" alt="${item.name}" class="cart-item-image"
               onerror="this.src='data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iODAiIGhlaWdodD0iODAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHJlY3Qgd2lkdGg9IjEwMCUiIGhlaWdodD0iMTAwJSIgZmlsbD0iI2RkZCIvPjx0ZXh0IHg9IjUwJSIgeT0iNTAlIiBmb250LXNpemU9IjEyIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkeT0iLjNlbSI+Tm8gSW1hZ2U8L3RleHQ+PC9zdmc+'">
          <div class="cart-item-details">
            <h4 class="cart-item-name">${item.name}</h4>
            <p class="cart-item-price">$${item.price} each</p>
            ${item.description ? `<p class="cart-item-description">${item.description}</p>` : ''}
            
            <!-- 🆕 ERP Stock Status -->
            <div class="stock-status ${stockStatusClass}">
              <strong>Stock:</strong> ${stockStatusText}
              ${item.lastStockCheck ? `<br><small>Checked: ${new Date(item.lastStockCheck).toLocaleTimeString()}</small>` : ''}
            </div>
          </div>
          <div class="cart-item-controls">
            <div class="quantity-controls">
              <button class="quantity-btn decrease-btn" data-product-id="${item.productId}" 
                ${item.quantity <= 1 ? 'disabled' : ''}>-</button>
              <span class="quantity">${item.quantity}</span>
              <button class="quantity-btn increase-btn" data-product-id="${item.productId}"
                ${!item.canOrder || item.quantity >= item.maxQuantity ? 'disabled' : ''}>+</button>
            </div>
            <div class="item-total" style="font-weight: bold;">$${itemTotal.toFixed(2)}</div>
            <button class="btn btn-danger remove-btn" data-product-id="${item.productId}">Remove</button>
          </div>
        </div>
      `;
    }).join('');

    cartDiv.innerHTML = cartHTML;
    
    // Update total display
    const cartTotalElement = document.getElementById("cartTotal");
    if (cartTotalElement) {
      cartTotalElement.textContent = total.toFixed(2);
    }
    
    // 🆕 Update checkout button state based on stock validation
    const hasOutOfStock = validatedCart.some(item => !item.canOrder);
    if (checkoutBtn) {
      checkoutBtn.disabled = hasOutOfStock;
      if (hasOutOfStock) {
        checkoutBtn.title = 'Please resolve stock issues before checkout';
        showWarning('Some items in your cart have insufficient stock. Please update quantities before checkout.');
      } else {
        checkoutBtn.title = '';
        hideWarning();
      }
    }
    
    // Attach event listeners for quantity controls
    attachCartEventListeners();
    
    return validatedCart;
  } catch (error) {
    console.error('Error loading cart:', error);
    cartDiv.innerHTML = "<p>Error loading cart</p>";
    return [];
  }
}

function attachCartEventListeners() {
  // Decrease quantity
  document.querySelectorAll('.decrease-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const productId = e.target.getAttribute('data-product-id');
      await updateCartQuantity(productId, -1);
    });
  });

  // Increase quantity
  document.querySelectorAll('.increase-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const productId = e.target.getAttribute('data-product-id');
      await updateCartQuantity(productId, 1);
    });
  });

  // Remove item
  document.querySelectorAll('.remove-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const productId = e.target.getAttribute('data-product-id');
      await removeFromCart(productId);
    });
  });
}

async function updateCartQuantity(productId, change) {
  try {
    // 🆕 Get real-time stock before updating
    if (change > 0) {
      const stockResponse = await get(`/api/erp/stock/${productId}`);
      const currentCart = await get(`cart/${customer.id}`);
      const currentItem = currentCart.find(item => item.productId === productId);
      
      if (currentItem && (currentItem.quantity + change) > stockResponse.stockLevel) {
        alert(`❌ Only ${stockResponse.stockLevel} items available in stock`);
        await loadCart(); // Refresh cart to show current stock
        return;
      }
    }
    
    // Get current cart
    const currentCart = await get(`cart/${customer.id}`);
    const itemIndex = currentCart.findIndex(item => item.productId === productId);
    
    if (itemIndex === -1) return;
    
    const newQuantity = currentCart[itemIndex].quantity + change;
    
    if (newQuantity <= 0) {
      await removeFromCart(productId);
      return;
    }
    
    // Update quantity in cart
    currentCart[itemIndex].quantity = newQuantity;
    await put(`cart/${customer.id}/update`, { cart: currentCart });
    
    // Reload cart display
    await loadCart();
  } catch (error) {
    console.error('Error updating quantity:', error);
    alert('Failed to update quantity');
  }
}

async function removeFromCart(productId) {
  try {
    // Get current cart
    const currentCart = await get(`cart/${customer.id}`);
    
    // Remove the item
    const updatedCart = currentCart.filter(item => item.productId !== productId);
    
    // Update cart
    await put(`cart/${customer.id}/update`, { cart: updatedCart });
    
    // Reload cart display
    await loadCart();
  } catch (error) {
    console.error('Error removing item:', error);
    alert('Failed to remove item from cart');
  }
}

// 🆕 FIXED: Enhanced checkout with proper ERP synchronization
checkoutBtn?.addEventListener("click", async () => {
  try {
    const cartItems = await get(`cart/${customer.id}`);
    
    if (!cartItems || cartItems.length === 0) {
      return alert("Your cart is empty");
    }

    // 🆕 Final ERP stock validation before checkout
    console.log("🔍 Final ERP stock validation before checkout...");
    const validatedCart = await validateCartWithERP(cartItems);
    const outOfStockItems = validatedCart.filter(item => !item.canOrder);
    
    if (outOfStockItems.length > 0) {
      alert('❌ Some items in your cart are out of stock. Please update your cart before checkout.');
      await loadCart(); // Refresh to show current stock status
      return;
    }

    // Show loading state
    checkoutBtn.disabled = true;
    const originalText = checkoutBtn.textContent;
    checkoutBtn.textContent = 'Processing with ERP...';

    // 🆕 CRITICAL FIX: Identify ERP products and include all necessary fields
    const completeOrderItems = cartItems.map(item => {
      // Check if product is from ERP (starts with ERP- or contains UUID)
      const isERPProduct = item.productId.startsWith('ERP-') || item.productId.includes('-');
      
      return {
        productId: item.productId,
        name: item.name,
        price: item.price,
        image: item.image,
        description: item.description || '',
        category: item.category || '',
        quantity: item.quantity,
        isERPProduct: isERPProduct // 🆕 Critical: Identify ERP products for sync
      };
    });

    const total = completeOrderItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);

    // 🆕 FIXED: Use the correct order data structure that matches our backend
    const orderData = {
      customer: {
        id: customer.id,
        name: customer.name || `${customer.firstName || ''} ${customer.lastName || ''}`.trim(),
        email: customer.email || ''
      },
      items: completeOrderItems,
      totalAmount: total,
      shippingAddress: customer.address || '',
      paymentMethod: 'credit_card'
    };

    console.log('🛒 Placing order with ERP sync:', JSON.stringify(orderData, null, 2));
    
    // 🆕 FIXED: Use the main orders endpoint (not /erp-sync) since our backend handles ERP sync automatically
    const result = await post("/api/orders", orderData);

    if (result.success) {
      // Clear user's cart using the cart API
      await put(`cart/${customer.id}/update`, { cart: [] });

      // 🆕 Enhanced success message with ERP details
      let successMessage = '✅ Order placed successfully!';
      if (result.erpOrderId) {
        successMessage += `\n📦 ERP Order ID: ${result.erpOrderId}`;
      }
      if (result.erpStatus) {
        successMessage += `\n🔄 ERP Sync: ${result.erpStatus}`;
      }
      if (result.localOrderId) {
        successMessage += `\n📋 Local Order ID: ${result.localOrderId}`;
      }
      
      console.log('✅ Order creation response:', result);
      alert(successMessage);
      
      // Redirect to orders page
      window.location.href = "orders.html";
    } else {
      throw new Error(result.error || 'Order creation failed');
    }
    
  } catch (error) {
    console.error('❌ Checkout error:', error);
    
    // 🆕 Better error handling with specific messages
    let errorMessage = 'Checkout failed. Please try again.';
    if (error.response?.data?.error) {
      errorMessage = error.response.data.error;
    } else if (error.message) {
      errorMessage = error.message;
    }
    
    alert(`❌ ${errorMessage}`);
    
    // Reset button state
    checkoutBtn.disabled = false;
    checkoutBtn.textContent = 'Proceed to Checkout';
  }
});

// 🆕 Refresh cart stock manually
window.refreshCartStock = async function() {
  console.log("🔄 Manually refreshing cart stock...");
  await loadCart();
};

// 🆕 Add notification function for better user feedback
function showNotification(message, type = 'info') {
  // Remove existing notifications
  const existingNotifications = document.querySelectorAll('.cart-notification');
  existingNotifications.forEach(notification => notification.remove());
  
  // Create new notification
  const notification = document.createElement('div');
  notification.className = `cart-notification ${type}`;
  notification.innerHTML = `
    <span class="notification-message">${message}</span>
    <button class="notification-close" onclick="this.parentElement.remove()">×</button>
  `;
  
  // Add styles if not already added
  if (!document.querySelector('#cart-notification-styles')) {
    const styles = document.createElement('style');
    styles.id = 'cart-notification-styles';
    styles.textContent = `
      .cart-notification {
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 12px 16px;
        border-radius: 4px;
        color: white;
        z-index: 1000;
        max-width: 400px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        display: flex;
        align-items: center;
        justify-content: space-between;
        animation: slideIn 0.3s ease-out;
      }
      .cart-notification.success { background: #10b981; }
      .cart-notification.error { background: #ef4444; }
      .cart-notification.info { background: #3b82f6; }
      .notification-close {
        background: none;
        border: none;
        color: white;
        font-size: 18px;
        cursor: pointer;
        margin-left: 10px;
      }
      @keyframes slideIn {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
      }
    `;
    document.head.appendChild(styles);
  }
  
  document.body.appendChild(notification);
  
  // Auto-remove after 5 seconds
  setTimeout(() => {
    if (notification.parentElement) {
      notification.remove();
    }
  }, 5000);
}

// Load cart when page loads
document.addEventListener('DOMContentLoaded', async () => {
  // Add refresh button if not exists
  if (!document.getElementById('refresh-stock-btn') && checkoutSection) {
    const refreshBtn = document.createElement('button');
    refreshBtn.id = 'refresh-stock-btn';
    refreshBtn.className = 'btn btn-secondary';
    refreshBtn.textContent = '🔄 Refresh Stock';
    refreshBtn.onclick = refreshCartStock;
    
    // Insert before checkout button
    checkoutSection.insertBefore(refreshBtn, checkoutBtn);
  }
  
  // Add warning container if not exists
  if (!document.getElementById('cart-warning')) {
    const warningDiv = document.createElement('div');
    warningDiv.id = 'cart-warning';
    warningDiv.className = 'warning-message';
    warningDiv.style.display = 'none';
    
    const cartContainer = document.querySelector('.cart-container') || document.body;
    cartContainer.prepend(warningDiv);
  }
  
  // Load initial cart
  await loadCart();
});

// 🆕 Make functions globally available
window.refreshCartStock = refreshCartStock;
window.showNotification = showNotification;
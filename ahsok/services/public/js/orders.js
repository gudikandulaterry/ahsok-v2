import { api } from './api.js';

// 🆕 FIXED: Retry ERP Sync function
async function retryERPSync(orderId, buttonElement) {
    try {
        console.log(`🔄 Retrying ERP sync for order: ${orderId}`);
        
        // Show loading state
        const originalText = buttonElement.innerHTML;
        buttonElement.innerHTML = '<span class="loading">Syncing...</span>';
        buttonElement.disabled = true;

        // Call the backend sync endpoint
        const response = await fetch(`/api/orders/${orderId}/sync-erp`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            }
        });

        const result = await response.json();

        if (result.success) {
            console.log('✅ ERP sync successful:', result);
            
            // Show success message
            showNotification('Order synced successfully with ERP!', 'success');
            
            // Update the UI
            updateOrderStatus(orderId, result.erpOrderId);
            
            // Reload the page after a delay to show updated status
            setTimeout(() => {
                window.location.reload();
            }, 2000);
            
        } else {
            console.error('❌ ERP sync failed:', result);
            
            // Show error message with details
            let errorMessage = 'Failed to sync with ERP';
            if (result.details) {
                errorMessage += `: ${result.details}`;
            } else if (result.error) {
                errorMessage += `: ${result.error}`;
            }
            
            showNotification(errorMessage, 'error');
            
            // Restore button
            buttonElement.innerHTML = originalText;
            buttonElement.disabled = false;
        }

    } catch (error) {
        console.error('💥 Error during ERP sync:', error);
        
        // Show error notification
        showNotification('Network error during ERP sync', 'error');
        
        // Restore button
        buttonElement.innerHTML = originalText;
        buttonElement.disabled = false;
    }
}

// 🆕 FIXED: Update order status in UI
function updateOrderStatus(orderId, erpOrderId) {
    // Find the order element
    const orderElement = document.querySelector(`[data-order-id="${orderId}"]`);
    if (!orderElement) return;
    
    // Update ERP status
    const erpStatusElement = orderElement.querySelector('.erp-status');
    if (erpStatusElement) {
        erpStatusElement.textContent = 'ERP Synced';
        erpStatusElement.className = 'erp-status synced';
    }
    
    // Update ERP Order ID
    const erpOrderIdElement = orderElement.querySelector('.erp-order-id');
    if (erpOrderIdElement) {
        erpOrderIdElement.textContent = erpOrderId || 'ERP-' + Date.now();
    }
    
    // Update sync button
    const syncButton = orderElement.querySelector('.retry-sync-btn');
    if (syncButton) {
        syncButton.style.display = 'none';
    }
}

// 🆕 FIXED: Show notification function
function showNotification(message, type = 'info') {
    // Remove existing notifications
    const existingNotifications = document.querySelectorAll('.sync-notification');
    existingNotifications.forEach(notification => notification.remove());
    
    // Create new notification
    const notification = document.createElement('div');
    notification.className = `sync-notification ${type}`;
    notification.innerHTML = `
        <span class="notification-message">${message}</span>
        <button class="notification-close" onclick="this.parentElement.remove()">×</button>
    `;
    
    // Add styles if not already added
    if (!document.querySelector('#sync-notification-styles')) {
        const styles = document.createElement('style');
        styles.id = 'sync-notification-styles';
        styles.textContent = `
            .sync-notification {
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
            .sync-notification.success { background: #10b981; }
            .sync-notification.error { background: #ef4444; }
            .sync-notification.info { background: #3b82f6; }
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
            .loading {
                display: inline-block;
                width: 16px;
                height: 16px;
                border: 2px solid #ffffff;
                border-radius: 50%;
                border-top-color: transparent;
                animation: spin 1s linear infinite;
            }
            @keyframes spin {
                to { transform: rotate(360deg); }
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

document.addEventListener("DOMContentLoaded", async () => {
  const customer = JSON.parse(localStorage.getItem("customer"));

  if (!customer) {
    alert("Please login first");
    window.location.href = "login.html";
    return;
  }

  const cartDiv = document.getElementById("cartItems");
  const checkoutBtn = document.getElementById("checkoutBtn");
  const emptyCartMessage = document.getElementById("emptyCartMessage");
  const checkoutSection = document.getElementById("checkoutSection");

  // 🆕 Initialize order page for ERP sync buttons
  console.log('📦 Orders page initialized');
  
  // Add click handlers to all sync buttons
  const syncButtons = document.querySelectorAll('.retry-sync-btn');
  syncButtons.forEach(button => {
    const orderId = button.getAttribute('data-order-id');
    if (orderId) {
      button.addEventListener('click', () => retryERPSync(orderId, button));
    }
  });
  
  // Log all orders for debugging
  const orders = document.querySelectorAll('[data-order-id]');
  console.log(`Found ${orders.length} orders on page`);
  
  orders.forEach(order => {
    const orderId = order.getAttribute('data-order-id');
    const erpStatus = order.querySelector('.erp-status')?.textContent;
    console.log(`Order ${orderId}: ERP Status = ${erpStatus}`);
  });

  // 🆕 ERP Stock Validation Functions
  async function validateCartWithERP(cartItems) {
    console.log("🔄 Validating cart items with ERP system...");
    
    const validatedCart = [];
    
    for (const item of cartItems) {
      try {
        // Get real-time stock level from ERP
        const stockResponse = await api.get(`/api/erp/stock/${item.productId || item.id}`);
        
        validatedCart.push({
          ...item,
          maxQuantity: stockResponse.stockLevel,
          canOrder: stockResponse.stockLevel >= (item.quantity || 1),
          currentStock: stockResponse.stockLevel,
          lastStockCheck: stockResponse.timestamp
        });
      } catch (error) {
        console.error(`❌ Failed to validate product ${item.productId || item.id}:`, error);
        // If ERP is unavailable, allow proceeding but show warning
        validatedCart.push({
          ...item,
          maxQuantity: item.quantity || 1,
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

  // Load cart from MongoDB with ERP validation
  async function loadCart() {
    try {
      // Get cart from MongoDB
      const cartItems = await api.get(`cart/${customer.id}`);
      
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
        const itemTotal = item.price * (item.quantity || 1);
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
          <div class="cart-item ${!item.canOrder ? 'out-of-stock' : ''}">
            <img src="${item.image || ''}" alt="${item.name}" width="80"
                 onerror="this.src='data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iODAiIGhlaWdodD0iODAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PHJlY3Qgd2lWR0aD0iMTAwJSIgaGVpZ2h0PSIxMDAlIiBmaWxsPSIjZGRkIi8+PHRleHQgeD0iNTAlIiB5PSI1MCUiIGZvbnQtc2l6ZT0iMTIiIHRleHQtYW5jaG9yPSJtaWRkbGUiIGR5PSIuM2VtIj5ObyBJbWFnZTwvdGV4dD48L3N2Zz4+'">
            <div>
              <p><strong>${item.name}</strong> x ${item.quantity || 1}</p>
              <p>Price: $${item.price} each</p>
              
              <!-- 🆕 ERP Stock Status -->
              <div class="stock-status ${stockStatusClass}">
                <strong>Stock:</strong> ${stockStatusText}
                ${item.lastStockCheck ? `<br><small>Checked: ${new Date(item.lastStockCheck).toLocaleTimeString()}</small>` : ''}
              </div>
              
              ${item.description ? `<p style="color: #666; font-size: 0.9rem;">${item.description}</p>` : ''}
              ${item.category ? `<p style="color: #888; font-size: 0.8rem;">Category: ${item.category}</p>` : ''}
            </div>
            <div>
              <p><strong>Total: $${(item.price * (item.quantity || 1)).toFixed(2)}</strong></p>
            </div>
          </div>
        `;
      }).join('');

      cartDiv.innerHTML = cartHTML;
      
      // Update total display
      const cartTotalElement = document.getElementById("cartTotal");
      if (cartTotalElement) {
        const overallTotal = cartItems.reduce((sum, item) => sum + (item.price * (item.quantity || 1)), 0);
        cartTotalElement.textContent = overallTotal.toFixed(2);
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
      
      return validatedCart;
    } catch (error) {
      console.error('Error loading cart:', error);
      cartDiv.innerHTML = "<p>Error loading cart</p>";
      return [];
    }
  }

  // 🆕 Enhanced Checkout with ERP synchronization
  checkoutBtn?.addEventListener("click", async () => {
    try {
      const cartItems = await api.get(`cart/${customer.id}`);
      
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

      // 🆕 FIX: Ensure all product details are included in the order
      const completeOrderItems = cartItems.map(item => ({
        productId: item.productId || item.id,
        name: item.name || 'Unknown Product',
        price: item.price || 0,
        image: item.image || '',
        description: item.description || '',
        category: item.category || '',
        quantity: item.quantity || 1,
        isERPProduct: item.productId && item.productId.startsWith('ERP-') // 🆕 Identify ERP products
      }));

      const total = completeOrderItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);

      const orderData = {
        customer: {
          id: customer.id,
          name: customer.name || `${customer.firstName || ''} ${customer.lastName || ''}`.trim(),
          email: customer.email || ''
        },
        items: completeOrderItems, // 🆕 Use items with complete details
        totalAmount: total,
        shippingAddress: customer.address || '',
        paymentMethod: 'credit_card'
      };

      console.log('🛒 Placing ERP-synced order:', orderData);
      
      // 🆕 Use the main orders endpoint (which now includes ERP sync)
      const result = await api.post("/api/orders", orderData);

      if (result.success) {
        // Clear cart after successful order using MongoDB API
        await api.put(`cart/${customer.id}/update`, { cart: [] });

        let successMessage = '✅ Order placed successfully!';
        if (result.erpOrderId) {
          successMessage += `\nERP Order ID: ${result.erpOrderId}`;
        }
        if (result.erpStatus) {
          successMessage += `\nERP Status: ${result.erpStatus}`;
        }
        
        alert(successMessage);
        window.location.href = "orders.html";
      } else {
        throw new Error(result.error || 'Order creation failed');
      }
      
    } catch (error) {
      console.error('❌ Checkout error:', error);
      const errorMessage = error.response?.data?.error || error.message || 'Checkout failed. Please try again.';
      alert(`❌ Checkout failed: ${errorMessage}`);
      
      // Reset button state
      checkoutBtn.disabled = false;
      checkoutBtn.textContent = 'Proceed to Checkout';
    }
  });

  // 🆕 FIXED: Display orders function with ERP sync buttons
  async function displayOrders() {
    try {
      const orders = await api.get(`/api/orders/customer/${customer.id}`);
      const ordersContainer = document.getElementById('orders-container');
      
      if (!ordersContainer) return; // Only run if orders container exists
      
      ordersContainer.innerHTML = orders.map(order => {
        const orderId = order._id || order.id;
        const erpStatus = order.erpStatus || (order.erpOrderId ? 'synced' : 'not_synced');
        const canRetrySync = erpStatus === 'failed' || erpStatus === 'not_synced';
        
        return `
          <div class="order-card" data-order-id="${orderId}">
            <div class="order-header">
              <h3>Order #${order.localOrderId || orderId}</h3>
              <span class="order-date">${new Date(order.createdAt || order.orderDate).toLocaleDateString()}</span>
            </div>
            
            <!-- 🆕 ERP Order Information with Sync Button -->
            <div class="erp-order-info">
              <strong>🔄 ERP Sync:</strong> 
              ${order.erpOrderId ? `
                <span class="erp-order-id">${order.erpOrderId}</span>
                <span class="erp-status synced">✓ Synced</span>
              ` : `
                <span class="erp-status ${erpStatus}">
                  ${erpStatus === 'failed' ? '✗ Sync Failed' : 
                    erpStatus === 'not_synced' ? '⚠️ Not Synced' : 
                    erpStatus === 'synced' ? '✓ Synced' : erpStatus}
                </span>
              `}
              
              ${canRetrySync ? `
                <button class="retry-sync-btn" data-order-id="${orderId}">
                  Retry Sync
                </button>
              ` : ''}
            </div>
            
            ${order.erpError ? `
              <div class="erp-error">
                <strong>Error:</strong> ${order.erpError.message || 'Unknown error'}
              </div>
            ` : ''}
            
            <div class="order-items">
              ${order.items.map(item => `
                <div class="order-item">
                  <span class="item-name">${item.name}</span>
                  <span class="item-quantity">Qty: ${item.quantity}</span>
                  <span class="item-price">$${item.price}</span>
                  <span class="item-total">$${(item.price * item.quantity).toFixed(2)}</span>
                  ${item.isERPProduct ? '<span class="erp-product-badge">ERP</span>' : ''}
                </div>
              `).join('')}
            </div>
            
            <div class="order-footer">
              <div class="order-total">
                <strong>Total: $${(order.totalAmount || order.total)?.toFixed(2) || '0.00'}</strong>
              </div>
              <div class="order-status status-${order.status || 'pending'}">
                Status: ${order.status || 'pending'}
              </div>
            </div>
          </div>
        `;
      }).join('') || '<p>No orders found.</p>';
      
      // 🆕 Re-initialize sync buttons after rendering orders
      const syncButtons = ordersContainer.querySelectorAll('.retry-sync-btn');
      syncButtons.forEach(button => {
        const orderId = button.getAttribute('data-order-id');
        if (orderId) {
          button.addEventListener('click', () => retryERPSync(orderId, button));
        }
      });
      
    } catch (error) {
      console.error('Failed to load orders:', error);
      const ordersContainer = document.getElementById('orders-container');
      if (ordersContainer) {
        ordersContainer.innerHTML = '<p class="error">Failed to load orders. Please try again.</p>';
      }
    }
  }

  // 🆕 Refresh cart stock manually
  window.refreshCartStock = async function() {
    console.log("🔄 Manually refreshing cart stock...");
    await loadCart();
  };

  // 🆕 Add refresh button dynamically
  function addRefreshButton() {
    if (!document.getElementById('refresh-stock-btn') && checkoutSection) {
      const refreshBtn = document.createElement('button');
      refreshBtn.id = 'refresh-stock-btn';
      refreshBtn.className = 'btn btn-secondary';
      refreshBtn.textContent = '🔄 Refresh Stock';
      refreshBtn.onclick = refreshCartStock;
      
      // Insert before checkout button
      checkoutSection.insertBefore(refreshBtn, checkoutBtn);
    }
  }

  // 🆕 Add warning container dynamically
  function addWarningContainer() {
    if (!document.getElementById('cart-warning')) {
      const warningDiv = document.createElement('div');
      warningDiv.id = 'cart-warning';
      warningDiv.className = 'warning-message';
      warningDiv.style.display = 'none';
      
      const cartContainer = document.querySelector('.cart-container') || document.body;
      cartContainer.prepend(warningDiv);
    }
  }

  // Initialize
  addWarningContainer();
  addRefreshButton();
  await loadCart();
  
  // Also display orders if we're on the orders page
  const ordersContainer = document.getElementById('orders-container');
  if (ordersContainer) {
    await displayOrders();
  }
});

// 🆕 FIXED: Make functions globally available for HTML onclick attributes
window.retryERPSync = retryERPSync;
window.showNotification = showNotification;
window.refreshCartStock = refreshCartStock;
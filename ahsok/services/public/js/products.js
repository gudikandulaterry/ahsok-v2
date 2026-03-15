import { get, post } from "./api.js";

// ========================
// STOCK HELPER FUNCTIONS
// ========================

// Stock class helper
function getStockClass(stock) {
  if (stock === 0) return 'out';
  if (stock < 5) return 'low';
  if (stock < 15) return 'medium';
  return 'high';
}

// Update stock display in product card
function updateStockDisplay(cardElement, stock) {
  const stockElement = cardElement.querySelector('.stock-badge');
  if (stockElement) {
    stockElement.textContent = stock === 0 ? 'Out of Stock' : `Stock: ${stock}`;
    stockElement.className = `stock-badge stock-${getStockClass(stock)}`;
  }
}

// Update product stock in UI
function updateProductStock(productId, newStock) {
  const productCard = document.querySelector(`[data-product-id="${productId}"]`);
  if (productCard) {
    updateStockDisplay(productCard, newStock);
  }
}

// Add refresh button to product cards
function addStockRefreshButton(productCard, productId, isERPProduct = false) {
  if (!isERPProduct) return; // Only for ERP products
  
  const refreshBtn = document.createElement('button');
  refreshBtn.className = 'btn-refresh-stock';
  refreshBtn.innerHTML = '<i class="fas fa-sync-alt"></i> Refresh Stock';
  refreshBtn.onclick = (e) => {
    e.stopPropagation();
    window.refreshStockFromAPI(productId);
  };
  
  const actionDiv = productCard.querySelector('.product-actions');
  if (actionDiv) {
    actionDiv.appendChild(refreshBtn);
  }
}

// Refresh stock function (using your existing API endpoint structure)
window.refreshStockFromAPI = async function(productId) {
  try {
    console.log(`🔄 Manually refreshing stock via API for product ${productId}...`);
    
    // Use your existing refreshStock function structure
    const stockInfo = await getStockStatus(productId);
    
    // Find the product card
    const productCard = document.querySelector(`.product-card button[onclick="addToCart('${productId}')"]`)?.closest('.product-card');
    if (!productCard) return;
    
    // Update stock display
    const stockElement = productCard.querySelector('.stock-status');
    const addButton = productCard.querySelector('button[onclick^="addToCart"]');
    const refreshButton = productCard.querySelector('button[onclick^="refreshStock"]');
    
    const stockStatusClass = stockInfo.stockCheckFailed ? 'stock-unknown' : 
                           stockInfo.inStock ? 'stock-in-stock' : 'stock-out-of-stock';
    
    const stockStatusText = stockInfo.stockCheckFailed ? 
      '⚠️ Stock check failed' : 
      stockInfo.inStock ? 
        `${stockInfo.stockLevel} in stock` : 
        'Out of stock';
    
    const buttonText = stockInfo.stockCheckFailed ? 'Check Stock' :
                     stockInfo.inStock ? 'Add to Cart' : 'Out of Stock';
    
    // Update the product card
    if (stockElement) {
      stockElement.className = `stock-status ${stockStatusClass}`;
      stockElement.innerHTML = `
        <strong>Stock:</strong> ${stockStatusText}
        ${stockInfo.timestamp ? `<br><small>Updated: ${new Date(stockInfo.timestamp).toLocaleTimeString()}</small>` : ''}
      `;
    }
    
    if (addButton) {
      addButton.disabled = stockInfo.stockCheckFailed ? false : !stockInfo.inStock;
      addButton.textContent = buttonText;
      addButton.className = stockInfo.stockCheckFailed ? 'btn-warning' : '';
    }
    
    if (refreshButton) {
      refreshButton.disabled = false;
    }
    
    // Show notification
    showNotification(`Stock refreshed: ${stockInfo.stockLevel} units available`, 'success');
    
    console.log(`✅ Stock refreshed for product ${productId}:`, stockInfo);
    return stockInfo.stockLevel;

  } catch (error) {
    console.error(`❌ Failed to refresh stock for product ${productId}:`, error);
    showNotification('Error refreshing stock', 'error');
    return null;
  }
};

// Auto-refresh stock every minute
function startAutoStockRefresh() {
  // Only run if we're on a product listing page
  if (!document.querySelector('.product-grid')) return;
  
  setInterval(() => {
    document.querySelectorAll('.product-card').forEach(card => {
      const productId = card.dataset.productId;
      // Only refresh ERP products
      if (card.dataset.source === 'erp') {
        // Use your existing refresh function
        getStockStatus(productId)
          .then(stockInfo => {
            const stockElement = card.querySelector('.stock-status');
            if (stockElement && stockInfo) {
              const stockStatusClass = stockInfo.stockCheckFailed ? 'stock-unknown' : 
                                     stockInfo.inStock ? 'stock-in-stock' : 'stock-out-of-stock';
              
              const stockStatusText = stockInfo.stockCheckFailed ? 
                '⚠️ Stock check failed' : 
                stockInfo.inStock ? 
                  `${stockInfo.stockLevel} in stock` : 
                  'Out of stock';
              
              stockElement.className = `stock-status ${stockStatusClass}`;
              stockElement.innerHTML = `
                <strong>Stock:</strong> ${stockStatusText}
                ${stockInfo.timestamp ? `<br><small>Updated: ${new Date(stockInfo.timestamp).toLocaleTimeString()}</small>` : ''}
              `;
            }
          })
          .catch(console.error);
      }
    });
  }, 60000); // Every minute
}

// Utility function for notifications
function showNotification(message, type = 'info') {
  // Create notification
  const notification = document.createElement('div');
  notification.className = `notification ${type}`;
  notification.textContent = message;
  notification.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    padding: 15px;
    border-radius: 5px;
    color: white;
    z-index: 1000;
    background-color: ${type === 'success' ? '#4CAF50' : type === 'error' ? '#f44336' : '#2196F3'};
    box-shadow: 0 4px 6px rgba(0,0,0,0.1);
    font-family: Arial, sans-serif;
    font-size: 14px;
    max-width: 300px;
  `;
  
  document.body.appendChild(notification);
  
  setTimeout(() => {
    notification.style.opacity = '0';
    notification.style.transition = 'opacity 0.5s';
    setTimeout(() => {
      if (notification.parentNode) {
        notification.remove();
      }
    }, 500);
  }, 3000);
}

// ========================
// EXISTING CODE BELOW - NO CHANGES TO EXISTING LOGIC
// ========================

document.addEventListener("DOMContentLoaded", async () => {
  const productCardsContainer = document.getElementById("productCardsContainer");
  
  console.log("🛒 FRONTEND DEBUG - Starting product load with ERP RPC sync...");

  // Add to cart function with ERP stock validation
  window.addToCart = async function(productId) {
    try {
      const customer = JSON.parse(localStorage.getItem('customer'));
      if (!customer) {
        alert('Please log in to add items to cart');
        window.location.href = 'login.html';
        return;
      }

      console.log(`🛒 Adding product ${productId} to cart with ERP validation...`);

      // Use the ERP-validated endpoint
      const result = await post('/api/cart/add-with-validation', {
        customerId: customer.id,
        productId: parseInt(productId),
        quantity: 1
      });

      if (result.success) {
        showNotification('Product added to cart!', 'success');
        updateCartCount();
      } else {
        showNotification(result.error || 'Failed to add product to cart', 'error');
      }
    } catch (error) {
      console.error('Failed to add to cart:', error);
      const errorMessage = error.response?.data?.error || error.message || 'Failed to add product to cart. Please try again.';
      showNotification(errorMessage, 'error');
    }
  };

  // Update cart count display
  function updateCartCount() {
    const customer = JSON.parse(localStorage.getItem('customer'));
    const cartCount = document.getElementById('cart-count');
    
    if (customer && cartCount) {
      // Fetch latest cart data to get accurate count
      get(`/api/customers/${customer.id}`)
        .then(customerData => {
          const itemCount = customerData.cart?.reduce((total, item) => total + item.quantity, 0) || 0;
          cartCount.textContent = itemCount;
          cartCount.style.display = itemCount > 0 ? 'inline' : 'none';
        })
        .catch(console.error);
    }
  }

  // Get real-time stock status from ERP
  async function getStockStatus(productId) {
    try {
      console.log(`📦 Checking ERP stock for product ${productId}...`);
      const stockResponse = await get(`/api/erp/stock/${productId}`);
      return {
        stockLevel: stockResponse.stockLevel,
        inStock: stockResponse.inStock,
        timestamp: stockResponse.timestamp
      };
    } catch (error) {
      console.error(`❌ Failed to get stock status for product ${productId}:`, error);
      return {
        stockLevel: 0,
        inStock: false,
        stockCheckFailed: true
      };
    }
  }

  // Get stock status for multiple products (batch)
  async function getBatchStockStatus(productIds) {
    try {
      console.log(`📦 Batch checking ERP stock for ${productIds.length} products...`);
      
      // Check stock for each product individually (since we don't have batch endpoint in your server.js)
      const stockPromises = productIds.map(productId => getStockStatus(productId));
      const stockResults = await Promise.all(stockPromises);
      
      const stockMap = {};
      productIds.forEach((productId, index) => {
        stockMap[productId] = stockResults[index];
      });
      
      return stockMap;
    } catch (error) {
      console.error('❌ Batch stock check failed:', error);
      return {};
    }
  }

  async function loadProducts(query = "", sort = "") {
    console.log("📡 Fetching products from API with ERP RPC sync...");
    
    let products = await get(`products${query}`);
    console.log("✅ API Response received:", products);
    
    // Debug: Log all products
    console.log("📦 ALL PRODUCTS FROM API:");
    products.forEach((p, i) => {
      console.log(`   [${i}] ID: ${p.id} | productId: ${p.productId} | Name: ${p.name} | Category: ${p.category}`);
    });

    // Debug: Count ERP products
    const erpProducts = products.filter(p => p.productId && (p.productId.includes('ERP') || p.productId.includes('TEST')));
    console.log(`🛒 FOUND ${erpProducts.length} ERP PRODUCTS IN FRONTEND:`);
    erpProducts.forEach(erp => {
      console.log(`   - ${erp.productId}: ${erp.name}`);
    });

    if (!products.length) {
      productCardsContainer.innerHTML = "<p>No products found.</p>";
      return;
    }

    // Show loading state while fetching stock data
    productCardsContainer.innerHTML = `
      <div class="loading-message">
        <p>🔄 Loading real-time stock information from ERP system...</p>
        <div class="loading-spinner"></div>
      </div>
    `;

    try {
      // Get real-time stock data for all products from ERP
      const productIds = products.map(p => p.id);
      const stockData = await getBatchStockStatus(productIds);
      
      console.log("📊 ERP Stock data received:", stockData);

      // Render products with real-time stock information
      productCardsContainer.innerHTML = products
        .map((p) => {
          const isERP = p.productId && (p.productId.includes('ERP') || p.productId.includes('TEST'));
          const stockInfo = stockData[p.id] || { stockLevel: 0, inStock: false, stockCheckFailed: true };
          
          console.log(`🎨 Rendering product: ${p.name} | ERP: ${isERP} | Stock: ${stockInfo.stockLevel} | In Stock: ${stockInfo.inStock}`);
          
          const stockStatusClass = stockInfo.stockCheckFailed ? 'stock-unknown' : 
                                 stockInfo.inStock ? 'stock-in-stock' : 'stock-out-of-stock';
          
          const stockStatusText = stockInfo.stockCheckFailed ? 
            '⚠️ Stock check failed' : 
            stockInfo.inStock ? 
              `${stockInfo.stockLevel} in stock` : 
              'Out of stock';
          
          const buttonText = stockInfo.stockCheckFailed ? 'Check Stock' :
                           stockInfo.inStock ? 'Add to Cart' : 'Out of Stock';
          
          const buttonDisabled = stockInfo.stockCheckFailed ? false : !stockInfo.inStock;

          return `
          <div class="product-card" data-product-id="${p.id}" data-source="${isERP ? 'erp' : 'mongo'}" style="${isERP ? 'border: 2px solid green; background: #f0fff0;' : ''}">
            <a href="product.html?id=${p.id}">
              <img src="${p.image || "https://via.placeholder.com/150"}" alt="${p.name}" class="product-image"/>
              <h3>${isERP ? '🆕 ' : ''}${p.name}</h3>
            </a>
            <p><strong>ID:</strong> ${p.id}</p>
            <p><strong>productId:</strong> ${p.productId || 'N/A'}</p>
            <p><strong>Brand:</strong> ${p.brand}</p>
            <p><strong>Category:</strong> ${p.category}</p>
            <p><strong>Price:</strong> <span class="highlight-price">$${p.price}</span></p>
            <p><strong>Rating:</strong> ${p.rating || "N/A"} ⭐</p>
            
            <!-- Real-time Stock Information -->
            <div class="stock-status ${stockStatusClass}">
              <strong>Stock:</strong> ${stockStatusText}
              ${stockInfo.timestamp ? `<br><small>Updated: ${new Date(stockInfo.timestamp).toLocaleTimeString()}</small>` : ''}
            </div>
            
            <button 
              onclick="addToCart('${p.id}')" 
              ${buttonDisabled ? 'disabled' : ''}
              class="${stockInfo.stockCheckFailed ? 'btn-warning' : ''}"
            >
              ${buttonText}
            </button>
            
            ${stockInfo.stockCheckFailed ? `
              <button onclick="refreshStock('${p.id}')" class="btn-secondary">
                🔄 Refresh Stock
              </button>
            ` : ''}
          </div>`;
        })
        .join("");

      console.log("✅ Products rendered with real-time ERP stock data");

      // Add data attributes for auto-refresh functionality
      document.querySelectorAll('.product-card').forEach(card => {
        const productId = card.dataset.productId;
        const isERP = card.dataset.source === 'erp';
        if (isERP) {
          addStockRefreshButton(card, productId, true);
        }
      });

    } catch (error) {
      console.error('❌ Failed to load stock data:', error);
      
      // Fallback: render products without stock data
      productCardsContainer.innerHTML = products
        .map((p) => {
          const isERP = p.productId && (p.productId.includes('ERP') || p.productId.includes('TEST'));
          
          return `
          <div class="product-card" data-product-id="${p.id}" data-source="${isERP ? 'erp' : 'mongo'}" style="${isERP ? 'border: 2px solid green; background: #f0fff0;' : ''}">
            <a href="product.html?id=${p.id}">
              <img src="${p.image || "https://via.placeholder.com/150"}" alt="${p.name}" class="product-image"/>
              <h3>${isERP ? '🆕 ' : ''}${p.name}</h3>
            </a>
            <p><strong>ID:</strong> ${p.id}</p>
            <p><strong>productId:</strong> ${p.productId || 'N/A'}</p>
            <p><strong>Brand:</strong> ${p.brand}</p>
            <p><strong>Category:</strong> ${p.category}</p>
            <p><strong>Price:</strong> <span class="highlight-price">$${p.price}</span></p>
            <p><strong>Rating:</strong> ${p.rating || "N/A"} ⭐</p>
            
            <!-- Stock Information Fallback -->
            <div class="stock-status stock-unknown">
              <strong>Stock:</strong> ⚠️ ERP system unavailable
            </div>
            
            <button onclick="addToCart('${p.id}')" class="btn-warning">
              Try Add to Cart
            </button>
            
            <button onclick="refreshStock('${p.id}')" class="btn-secondary">
              🔄 Retry Stock Check
            </button>
          </div>`;
        })
        .join("");
    }
  }

  // Refresh stock for a specific product
  window.refreshStock = async function(productId) {
    console.log(`🔄 Manually refreshing stock for product ${productId}...`);
    
    const productCard = document.querySelector(`.product-card button[onclick="addToCart('${productId}')"]`)?.closest('.product-card');
    if (!productCard) return;

    // Show loading state
    const stockElement = productCard.querySelector('.stock-status');
    const addButton = productCard.querySelector('button[onclick^="addToCart"]');
    const refreshButton = productCard.querySelector('button[onclick^="refreshStock"]');
    
    if (stockElement) stockElement.innerHTML = '<strong>Stock:</strong> 🔄 Checking...';
    if (addButton) addButton.disabled = true;
    if (refreshButton) refreshButton.disabled = true;

    try {
      const stockInfo = await getStockStatus(productId);
      
      const stockStatusClass = stockInfo.stockCheckFailed ? 'stock-unknown' : 
                             stockInfo.inStock ? 'stock-in-stock' : 'stock-out-of-stock';
      
      const stockStatusText = stockInfo.stockCheckFailed ? 
        '⚠️ Stock check failed' : 
        stockInfo.inStock ? 
          `${stockInfo.stockLevel} in stock` : 
          'Out of stock';
      
      const buttonText = stockInfo.stockCheckFailed ? 'Check Stock' :
                       stockInfo.inStock ? 'Add to Cart' : 'Out of Stock';
      
      // Update the product card
      if (stockElement) {
        stockElement.className = `stock-status ${stockStatusClass}`;
        stockElement.innerHTML = `
          <strong>Stock:</strong> ${stockStatusText}
          ${stockInfo.timestamp ? `<br><small>Updated: ${new Date(stockInfo.timestamp).toLocaleTimeString()}</small>` : ''}
        `;
      }
      
      if (addButton) {
        addButton.disabled = stockInfo.stockCheckFailed ? false : !stockInfo.inStock;
        addButton.textContent = buttonText;
        addButton.className = stockInfo.stockCheckFailed ? 'btn-warning' : '';
      }
      
      if (refreshButton) {
        refreshButton.disabled = false;
      }

      showNotification(`Stock refreshed: ${stockInfo.stockLevel} units available`, 'success');
      console.log(`✅ Stock refreshed for product ${productId}:`, stockInfo);

    } catch (error) {
      console.error(`❌ Failed to refresh stock for product ${productId}:`, error);
      
      if (stockElement) {
        stockElement.className = 'stock-status stock-unknown';
        stockElement.innerHTML = '<strong>Stock:</strong> ❌ Refresh failed';
      }
      
      if (addButton) {
        addButton.disabled = false;
        addButton.textContent = 'Try Add to Cart';
        addButton.className = 'btn-warning';
      }
      
      if (refreshButton) {
        refreshButton.disabled = false;
      }
      
      showNotification('Failed to refresh stock', 'error');
    }
  };

  // Check ERP system status
  async function checkERPStatus() {
    try {
      const status = await get('/api/erp/health');
      console.log('🏥 ERP System Status:', status);
      
      // Update ERP status indicator if exists
      const statusElement = document.getElementById('erp-status');
      if (statusElement) {
        if (status.status === 'healthy') {
          statusElement.textContent = 'ERP: Connected';
          statusElement.className = 'erp-status connected';
        } else {
          statusElement.textContent = 'ERP: Issues';
          statusElement.className = 'erp-status disconnected';
        }
      }
    } catch (error) {
      console.error('❌ Failed to check ERP status:', error);
      
      const statusElement = document.getElementById('erp-status');
      if (statusElement) {
        statusElement.textContent = 'ERP: Offline';
        statusElement.className = 'erp-status disconnected';
      }
    }
  }

  // Initial load
  await loadProducts();
  await checkERPStatus();
  updateCartCount();
  
  // Start auto stock refresh
  startAutoStockRefresh();

  console.log("✅ Product page initialized with ERP RPC synchronization and stock management");
});
// API utility functions with enhanced error handling and dual compatibility

const API_BASE = "http://localhost:5000/api";
const baseURL = window.location.origin;

// Enhanced error handling function
async function handleResponse(response) {
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const error = new Error(errorData.error || `HTTP error! status: ${response.status}`);
    error.response = { data: errorData };
    throw error;
  }
  return response.json();
}

// Original simple functions (for backward compatibility)
export const get = async (endpoint) => {
  const res = await fetch(`${API_BASE}/${endpoint}`);
  return handleResponse(res);
};

export const post = async (endpoint, data) => {
  const res = await fetch(`${API_BASE}/${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return handleResponse(res);
};

export const put = async (endpoint, data) => {
  const res = await fetch(`${API_BASE}/${endpoint}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return handleResponse(res);
};

export const del = async (endpoint) => {
  const res = await fetch(`${API_BASE}/${endpoint}`, { 
    method: "DELETE" 
  });
  return handleResponse(res);
};

// Enhanced API object with better error handling and baseURL compatibility
export const api = {
  async get(endpoint) {
    // Support both relative paths (starting with /) and full URLs
    const url = endpoint.startsWith('/') ? `${baseURL}${endpoint}` : `${API_BASE}/${endpoint}`;
    const response = await fetch(url);
    return handleResponse(response);
  },

  async post(endpoint, data) {
    const url = endpoint.startsWith('/') ? `${baseURL}${endpoint}` : `${API_BASE}/${endpoint}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data)
    });
    return handleResponse(response);
  },

  async put(endpoint, data) {
    const url = endpoint.startsWith('/') ? `${baseURL}${endpoint}` : `${API_BASE}/${endpoint}`;
    const response = await fetch(url, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data)
    });
    return handleResponse(response);
  },

  async delete(endpoint) {
    const url = endpoint.startsWith('/') ? `${baseURL}${endpoint}` : `${API_BASE}/${endpoint}`;
    const response = await fetch(url, {
      method: 'DELETE'
    });
    return handleResponse(response);
  }
};

// Utility function for ERP-specific calls with retry logic
export const erpApi = {
  async callWithRetry(endpoint, data, maxRetries = 3) {
    let lastError;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        console.log(`🔄 ERP API attempt ${attempt}/${maxRetries}: ${endpoint}`);
        const result = await api.post(endpoint, data);
        console.log(`✅ ERP API success: ${endpoint}`);
        return result;
      } catch (error) {
        lastError = error;
        console.warn(`❌ ERP API attempt ${attempt} failed:`, error.message);
        
        if (attempt < maxRetries) {
          // Wait before retry (exponential backoff)
          const delay = Math.min(1000 * Math.pow(2, attempt - 1), 10000);
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }
    
    throw new Error(`ERP API failed after ${maxRetries} attempts: ${lastError.message}`);
  },

  // ERP-specific methods
  async getStock(productId) {
    return this.callWithRetry('/api/erp/stock/check', { productId });
  },

  async createOrder(orderData) {
    return this.callWithRetry('/api/erp/orders/create', orderData);
  },

  async checkHealth() {
    try {
      return await api.get('/api/erp/health');
    } catch (error) {
      throw new Error(`ERP health check failed: ${error.message}`);
    }
  }
};

// Default export for convenience
export default api;
# 🛒 Ahsok Web Shop

A simple full-stack e-commerce web application built with **HTML, CSS, JavaScript, and Node.js (Express)**. It allows users to register, log in, browse products, manage a shopping cart, place orders, and view order history.\</comment-tag id="1" text="To make the introduction more engaging and professional, consider adding tech stack badges for a quick visual summary. Including a high-level screenshot or GIF would also make the project's purpose immediately clear to visitors. Example:
'A simple full-stack e-commerce web application...

  '
This adds visual appeal and makes the README more scannable.

## 📂 Project Structure

```
ahsok/
├─ data/                  # Stores JSON data for products, customers, and orders
│  ├─ Images/             # Product images
│  ├─ uploads/            # User-uploaded profile images
│  ├─ customers.json      # Customer data (users are stored here)
│  ├─ products.json       # Product data
│  └─ orders.json         # Order data
├─ js/                    # Frontend JavaScript modules
│  ├─ api.js              # Handles API calls (GET, POST, PUT)
│  ├─ cart.js             # Cart page logic
│  ├─ customers.js        # Customer registration/login logic
│  ├─ orders.js           # Order page logic
│  └─ products.js         # Product listing and add-to-cart logic
├─ node_modules/          # Node.js dependencies
├─ public/                # Public assets like logos
├─ index.html             # Home page with product listing
├─ cart.html              # Shopping cart page
├─ login.html             # Login page
├─ register.html          # Registration page
├─ orders.html            # User orders page
├─ profile.html           # User profile page
├─ product.html           # Single product detail page
├─ footer.html            # Reusable footer component
├─ server.js              # Node.js backend server
├─ style.css              # Stylesheet for all pages
├─ package.json           # Node.js project manifest
└─ package-lock.json      # Node.js dependency lock file
s
```

## ⚡ Features

  * **User Authentication & Profile Management**

      * Register a new account with an optional profile image, stored on the server.

      * User login that saves the customer object to `localStorage` to manage the session state on the client-side.

      * View profile details, including name, email, address, and last login, fetched from the server.

      * Logout functionality that clears the session from `localStorage`.

  * **Product Browsing**

      * View a grid of all available products on the home page.

      * Click a product to view its details.

  * **Shopping Cart**

      * The user's cart is stored and managed within `customers.json` on the server, ensuring it persists across different sessions and devices.

      * Add products to the cart.

      * View all items in the cart.

      * Increase, decrease, or remove items, with all changes synchronized with the server in real-time.

  * **Order Management**

      * Checkout items from the cart to create a new, persistent order record in `orders.json`.

      * View a history of all past orders.

      * The server automatically clears the user's cart in `customers.json` after a successful order.

  * **Backend API**

      * RESTful API endpoints for customers, products, cart, and orders.

      * Handles file uploads for profile pictures using `multer`.

      * Data persistence using local JSON files as a database.

  * **Responsive Frontend**

      * Dynamic navigation bar that changes based on user login status.

      * Separate navigation layouts for desktop and mobile views.

      * Clean and responsive UI for all pages.

## 🛠️ Tech Stack

  * **Frontend:** HTML, CSS, JavaScript (ES6 Modules)

  * **Backend:** Node.js, Express.js

  * **Middleware:**

      * `cors`: For enabling Cross-Origin Resource Sharing.

      * `body-parser`: For parsing incoming request bodies.

      * `multer`: For handling `multipart/form-data`, used for file uploads.

  * **Data Storage:** JSON files acting as a server-side database.

  * \<comment-tag id="2"\>**Session Management:** Client-side using Browser `localStorage`.\</comment-tag id="2" text="To demonstrate security awareness, it's crucial to add a prominent warning about the project's security limitations here. This shows that you understand best practices, even if they weren't implemented for simplicity. Example:
    '**Session Management:** Client-side using Browser `localStorage`.

> **⚠️ Security Note:** This project is for demonstration purposes. User passwords are stored in plain text. For a production environment, always hash passwords using a library like `bcrypt`.'" type="suggestion"\>

\#\#📋 Requirements

\<comment-tag id="3"\>\#\#\# Software

  * Node.js (v18.x or later recommended)

  * npm (which comes bundled with Node.js)

  * A modern web browser like Chrome, Firefox, or Edge.

### Knowledge

  * Basic familiarity with the command line/terminal.

  * Fundamental understanding of HTML, CSS, and JavaScript.\</comment-tag id="3" text="This section is good, but it would be more practical if converted into a step-by-step 'Installation and Usage' guide. This is a standard and highly useful section in any project README, as it tells a developer exactly how to get started. Example:
    '\#\# 🚀 Installation and Usage

<!-- end list -->

1.  **Prerequisites:** Make sure you have Node.js and npm installed.
2.  **Clone the repository:**
    ```bash
    git clone <your-repo-url>
    cd ahsok
    ```
3.  **Install dependencies:**
    ```bash
    npm install
    ```
4.  **Run the server:**
    ```bash
    node server.js
    ```
5.  **Open the application:**
    Navigate to `http://localhost:5000` in your web browser.'" type="suggestion"\>

\<comment-tag id="4"\>\#\# ⚙️ Application Workflow & Mechanism\</comment-tag id="4" text="Before this detailed workflow, it would be beneficial to add a quick-reference API endpoints table. This provides a high-level summary for developers who want to understand the API structure without reading through the entire mechanism. Example:
'\#\# 📝 API Endpoints
| Method | Endpoint | Description |
|---|---|---|
| POST | /api/customers | Register a new user. |
| POST | /api/customers/login | Authenticate a user. |
| GET | /api/products | Fetch all products. |
| POST | /api/cart/add | Add a product to the cart. |
| PUT | /api/customers/:id | Update a user's cart. |
| POST | /api/orders | Create a new order. |
| GET | /api/orders | Fetch all orders. |

## ⚙️ Application Workflow & Mechanism'" type="suggestion"\>

This section provides a detailed breakdown of how the application functions, clarifying the roles of the server-side JSON database and client-side `localStorage`.

### 1\. User Registration

1.  **Frontend (`register.html`)**: A new user fills out the registration form, including an optional profile image.

2.  **API Call**: On submission, the browser sends a `POST` request with `FormData` to the `/api/customers` endpoint.

3.  **Backend (`server.js`)**:

      * The server receives the request. The `multer` middleware saves the uploaded image to `data/uploads/` and provides the file path.

      * The server reads `customers.json`, checks for duplicate emails, and creates a new user object.

      * This new user, with an empty `cart` array, is saved into `customers.json`. This file acts as the primary user database.

### 2\. User Login & Session Management

1.  **Frontend (`login.html`)**: The user enters their email and password.

2.  **API Call**: A `POST` request is sent to `/api/customers/login`.

3.  **Backend (`server.js`)**:

      * The server searches `customers.json` for a matching user.

      * If found, it updates the `lastLogin` timestamp and returns the full customer object in the response.

4.  **Session Creation (Frontend)**:

      * Upon successful login, the frontend **stores the entire received customer object in `localStorage`**.

      * **This is the core of the "session"**: On every page load, scripts check if this object exists in `localStorage`. If it does, the user is considered logged in. The user's ID from this object is used in all subsequent API calls to identify them to the server.

\<comment-tag id="5"\>\#\#\# 3. Product & Cart Tracking\</comment-tag id="5" text="This header is a bit generic. Making it more descriptive will improve readability and help readers quickly grasp the core concept of this section—that the cart is managed on the server. Suggestion:
'\#\#\# 3. Managing the User's Cart (Server-Side)'
This title is more explicit about what's happening (managing the cart) and where (on the server), adding clarity." type="suggestion"\>

1.  **Adding to Cart (`product.html`)**: A logged-in user clicks "Add to Cart".

2.  **API Call**: The browser sends a `POST` request to `/api/cart/add`, including the `customerId` (from `localStorage`) and the product details.

3.  **Backend (`server.js`)**:

      * The server finds the user in `customers.json` using their ID.

      * It updates their `cart` array within the JSON file—either by adding a new item or incrementing the quantity of an existing one.

      * **The single source of truth for the cart is always the `customers.json` file on the server.**

4.  **Managing Cart (`cart.html`)**:

      * The page loads the user's cart by fetching the latest customer data from the server.

      * When a user updates quantities or removes an item, the frontend immediately sends a `PUT` request to `/api/customers/:id`.

      * This request contains the user's entire customer object with the modified cart, which the server uses to overwrite the old record in `customers.json`, keeping it perfectly in sync.

### 4\. Checkout and Order Creation

1.  **Frontend (`cart.html`)**: When the user clicks "Checkout", an order object is created.

2.  **API Call**: A `POST` request is sent to `/api/orders`.

3.  **Backend (`server.js`)**:

      * The server adds the new order to `orders.json`.

      * It then finds the user in `customers.json` and **clears their cart array**.

      * Both `orders.json` and `customers.json` are saved, ensuring the transaction is complete and the cart is empty for future shopping.

### 5\. Viewing Profile & Orders

1.  **Frontend (`profile.html`, `orders.html`)**:

      * The pages retrieve the user's ID from the object stored in `customer.json`.

      * They use this ID to fetch the relevant data from the server (`/api/customers` and `/api/orders`).

      * The frontend then filters the orders or displays the profile information returned by the server. The profile image path from the `customer` object is used to display the user's avatar.


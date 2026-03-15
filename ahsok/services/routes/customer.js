// routes/customer.js
import express from 'express';
import bcrypt from 'bcrypt';
import { Customer } from '../models/customer.js';

const router = express.Router();

// Handle file uploads
const multer = await import('multer');
const upload = multer.default({ 
  dest: 'uploads/',
  limits: { fileSize: 5 * 1024 * 1024 } // 5MB limit
});

// ✅ REGISTER
router.post("/", upload.single('profileImage'), async (req, res) => {
  try {
    const { name, email, password } = req.body;

    console.log("[register] Attempting registration with email:", email);

    if (!name || !email || !password) {
      console.log("[register] Missing required fields");
      return res.status(400).json({ error: "All fields are required" });
    }

    // Normalize email
    const normalizedEmail = email.trim().toLowerCase();

    // Check if email already exists in MongoDB
    const existingCustomer = await Customer.findOne({ email: normalizedEmail });
    if (existingCustomer) {
      console.log("[register] Email already exists:", normalizedEmail);
      return res.status(409).json({ error: "Email already registered" });
    }

    // Hash password before saving
    const hashedPassword = await bcrypt.hash(password, 10);
    console.log("[register] Password hashed successfully");

    // Create new customer in MongoDB
    const newCustomer = await Customer.create({
      name,
      email: normalizedEmail,
      password: hashedPassword,
      profileImage: req.file ? `/uploads/${req.file.filename}` : null,
      address: req.body.address || '',
      lastLogin: null,
      cart: [],
      purchaseHistory: []
    });

    console.log("[register] New customer saved successfully with ID:", newCustomer._id);

    // Return customer without password for security
    const customerObj = newCustomer.toObject();
    delete customerObj.password;
    res.status(201).json({
      message: "Registration successful",
      customer: { ...customerObj, id: customerObj._id }
    });
  } catch (err) {
    console.error("[register] Registration error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ✅ LOGIN
router.post("/login", async (req, res) => {
  try {
    // Check if we have the required fields
    if (!req.body || !req.body.email || !req.body.password) {
      console.log("[login] Missing email or password in request:", req.body);
      return res.status(400).json({ error: "Email and password are required" });
    }

    console.log("[login] Attempting login with email:", req.body.email);
    const { email, password } = req.body;
    const normalizedEmail = String(email).trim().toLowerCase();

    // Find the customer in MongoDB
    const customer = await Customer.findOne({ email: normalizedEmail });

    if (!customer) {
      console.log("[login] No customer found with email:", normalizedEmail);
      return res.status(401).json({ error: "Invalid credentials" });
    }
    console.log("[login] Found customer:", customer.name);

    // Check if password exists
    if (!customer.password) {
      console.error("[login] Customer has no password");
      return res.status(500).json({ error: "Account setup incomplete" });
    }

    // Verify password using bcrypt
    console.log("[login] Verifying password...");
    let passwordMatch = false;

    try {
      passwordMatch = await bcrypt.compare(password, customer.password);
      console.log("[login] Password verification result:", passwordMatch);
    } catch (err) {
      console.error("[login] Password verification error:", err);
      return res.status(500).json({ error: "Error verifying password" });
    }

    if (!passwordMatch) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    // Update last login time
    customer.lastLogin = new Date();
    await customer.save();

    // Return customer without password for security
    const customerObj = customer.toObject();
    delete customerObj.password;
    console.log("[login] Login successful for customer:", customerObj._id);
    res.json({
      message: "Login successful",
      customer: { ...customerObj, id: customerObj._id }
    });
  } catch (err) {
    console.error("[login] Login error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;

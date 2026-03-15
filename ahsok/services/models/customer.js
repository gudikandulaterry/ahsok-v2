import mongoose from "mongoose";

const customerSchema = new mongoose.Schema({
  name: String,
  email: { 
    type: String, 
    required: true, 
    unique: true 
  },
  address: String,
  password: String,
  profileImage: String,
  lastLogin: Date,
  cart: [{
    productId: {
      type: String,
      required: true
    },
    name: String,
    price: Number,
    image: String,
    quantity: {
      type: Number,
      default: 1
    },
    isERPProduct: {
      type: Boolean,
      default: false
    }
  }],
  purchaseHistory: [{ 
    type: mongoose.Schema.Types.ObjectId, 
    ref: "Order" 
  }]
}, {
  timestamps: true
});

// ✅ FIX: Check if model already exists before creating it
const Customer = mongoose.models.Customer || mongoose.model("Customer", customerSchema);

export { Customer };
export default Customer;
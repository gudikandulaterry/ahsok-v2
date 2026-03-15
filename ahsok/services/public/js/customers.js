// js/customers.js
import { post } from "./api.js";

document.addEventListener("DOMContentLoaded", () => {
  const registerForm = document.getElementById("registerForm");

  if (registerForm) {
    registerForm.addEventListener("submit", async (e) => {
      e.preventDefault();

      const formData = new FormData(registerForm); // Automatically includes image file

      try {
        const response = await fetch("/api/customers", {
          method: "POST",
          body: formData, // no headers needed for FormData
        });

        const data = await response.json();
        if (response.ok) {
          alert("Registration successful!");
          window.location.href = "login.html";
        } else {
          alert(data.error || "Error registering user");
        }
      } catch (error) {
        console.error(error);
        alert("Error registering user");
      }
    });
  }
});

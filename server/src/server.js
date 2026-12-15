
const express = require("express");
const cors = require("cors");
require("dotenv").config();
const supabase = require("./supabase");
const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Home route
app.get("/", (req, res) => {
    res.send("Inventory Management System API is running!");
});
app.get("/api/supabase-test", async (req, res) => {
    try {
        const { data, error } = await supabase
            .from("products")
            .select("*")
            .limit(1);

        if (error) {
            return res.status(500).json({
                status: "Failed",
                message: error.message
            });
        }

        res.json({
            status: "Success",
            message: "Supabase connection is working!",
            data: data
        });

    } catch (error) {
        res.status(500).json({
            status: "Failed",
            message: error.message
        });
    }
});
// Health check route
app.get("/api/health", (req, res) => {
    res.json({
        status: "Success",
        message: "Backend is working properly"
    });
});

// Server port
const PORT = process.env.PORT || 5000;

// Start server
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});

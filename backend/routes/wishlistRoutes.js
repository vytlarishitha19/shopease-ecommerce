"use strict";

const express = require("express");
const router = express.Router();

const { prisma } = require("../config/database");
const { requireLogin } = require("../middleware/authMiddleware");

// GET /api/wishlist
// Retrieve the logged-in user's wishlist
router.get("/", requireLogin, async (req, res, next) => {
    try {
        const items = await prisma.wishlistItem.findMany({
            where: {
                userId: req.session.userId
            },
            include: {
                product: true
            },
            orderBy: {
                createdAt: "desc"
            }
        });

        res.json(items.map(item => item.product));

    } catch (error) {
        next(error);
    }
});

// POST /api/wishlist/:productId
// Add a product to wishlist
router.post("/:productId", requireLogin, async (req, res, next) => {
    try {
        const productId = Number(req.params.productId);

        if (!Number.isSafeInteger(productId) || productId <= 0) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        const product = await prisma.product.findUnique({
            where: { id: productId }
        });

        if (!product) {
            return res.status(404).json({
                message: "Product not found."
            });
        }

        await prisma.wishlistItem.upsert({
            where: {
                userId_productId: {
                    userId: req.session.userId,
                    productId
                }
            },
            update: {},
            create: {
                userId: req.session.userId,
                productId
            }
        });

        res.status(201).json({
            message: "Product added to wishlist."
        });

    } catch (error) {
        next(error);
    }
});

// DELETE /api/wishlist/:productId
// Remove a product from wishlist
router.delete("/:productId", requireLogin, async (req, res, next) => {
    try {
        const productId = Number(req.params.productId);

        if (!Number.isSafeInteger(productId) || productId <= 0) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        await prisma.wishlistItem.deleteMany({
            where: {
                userId: req.session.userId,
                productId
            }
        });

        res.json({
            message: "Product removed from wishlist."
        });

    } catch (error) {
        next(error);
    }
});

module.exports = router;
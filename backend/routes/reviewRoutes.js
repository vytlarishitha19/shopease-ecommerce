"use strict";

const express = require("express");
const router = express.Router();

const { prisma } = require("../config/database");
const { requireLogin } = require("../middleware/authMiddleware");

// GET /api/reviews/:productId
// Retrieve reviews for a product
router.get("/:productId", async (req, res, next) => {
    try {
        const productId = Number(req.params.productId);

        if (!Number.isSafeInteger(productId) || productId <= 0) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        const product = await prisma.product.findUnique({
            where: { id: productId },
            select: { id: true }
        });

        if (!product) {
            return res.status(404).json({
                message: "Product not found."
            });
        }

        const reviews = await prisma.review.findMany({
            where: {
                productId
            },
            include: {
                user: {
                    select: {
                        name: true
                    }
                }
            },
            orderBy: {
                createdAt: "desc"
            }
        });

        const formattedReviews = reviews.map(review => ({
            id: review.id,
            productId: review.productId,
            rating: review.rating,
            comment: review.comment,
            createdAt: review.createdAt,
            customerName: review.user.name
        }));

        res.json(formattedReviews);

    } catch (error) {
        next(error);
    }
});

// POST /api/reviews
// Submit or update a verified-purchaser review
router.post("/", requireLogin, async (req, res, next) => {
    try {
        const productId = Number(req.body.productId);
        const rating = Number(req.body.rating);
        const comment = String(req.body.comment || "").trim();

        if (
            !Number.isSafeInteger(productId) ||
            productId <= 0 ||
            !Number.isInteger(rating) ||
            rating < 1 ||
            rating > 5 ||
            comment.length < 3 ||
            comment.length > 1000
        ) {
            return res.status(400).json({
                message: "Enter a valid rating and review. Review must be between 3 and 1000 characters."
            });
        }

        const product = await prisma.product.findUnique({
            where: { id: productId },
            select: { id: true }
        });

        if (!product) {
            return res.status(404).json({
                message: "Product not found."
            });
        }

        // Verify that this customer purchased the product
        const purchase = await prisma.orderItem.findFirst({
            where: {
                productId,
                order: {
                    userId: req.session.userId,
                    status: {
                        notIn: ["Cancelled", "Canceled"]
                    }
                }
            }
        });

        if (!purchase) {
            return res.status(403).json({
                message: "Only customers who purchased this product can submit a review."
            });
        }

        // One review per customer per product.
        // A later submission updates the existing review.
        const review = await prisma.review.upsert({
            where: {
                userId_productId: {
                    userId: req.session.userId,
                    productId
                }
            },
            update: {
                rating,
                comment
            },
            create: {
                userId: req.session.userId,
                productId,
                rating,
                comment
            },
            include: {
                user: {
                    select: {
                        name: true
                    }
                }
            }
        });

        res.status(201).json({
            id: review.id,
            productId: review.productId,
            rating: review.rating,
            comment: review.comment,
            createdAt: review.createdAt,
            customerName: review.user.name,
            message: "Review submitted successfully."
        });

    } catch (error) {
        next(error);
    }
});

module.exports = router;
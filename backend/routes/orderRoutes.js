"use strict";

// =====================================
// SHOPEASE ORDER MANAGEMENT
// PostgreSQL + Prisma ORM
// =====================================

const express = require("express");

const { z } = require("zod");

const { Prisma } = require("@prisma/client");

const { prisma } = require("../config/database");

const {
    requireLogin,
    requireAdmin
} = require("../middleware/authMiddleware");

const router = express.Router();


// =====================================
// VALIDATION
// =====================================

const orderSchema = z.object({

    items: z.array(

        z.object({

            productId: z.number()
                .int()
                .positive(),

            quantity: z.number()
                .int()
                .min(1)
                .max(100)

        }).strict()

    ).min(1).max(100)

}).strict();

const statusSchema = z.object({

    status: z.enum([
        "Placed",
        "Processing",
        "Shipped",
        "Delivered",
        "Cancelled"
    ])

}).strict();

const progressStatuses = [
    "Placed",
    "Processing",
    "Shipped",
    "Delivered"
];


// =====================================
// ERROR HELPER
// =====================================

function orderError(message, status = 400) {

    const error = new Error(message);

    error.status = status;

    return error;

}


// =====================================
// PLACE ORDER
// =====================================

router.post(
    "/",
    requireLogin,
    async (req, res, next) => {

        try {

            const parsed = orderSchema.safeParse(req.body);

            if (!parsed.success) {

                return res.status(400).json({
                    message: "Invalid shopping cart."
                });

            }

            const items = parsed.data.items;

            const productIds = items.map(
                item => item.productId
            );

            // Prevent duplicate product entries
            if (
                new Set(productIds).size !== productIds.length
            ) {

                return res.status(400).json({
                    message: "Duplicate products in cart."
                });

            }

            const sortedItems = [...items].sort(
                (a, b) => a.productId - b.productId
            );

            const result = await prisma.$transaction(

                async tx => {

                    let total = new Prisma.Decimal(0);

                    const purchasedItems = [];

                    for (const item of sortedItems) {

                        const product =
                            await tx.product.findUnique({

                                where: {
                                    id: item.productId
                                }

                            });

                        if (!product) {

                            throw orderError(
                                "A selected product no longer exists.",
                                400
                            );

                        }

                        // Atomically reserve available stock
                        const stockUpdate =
                            await tx.product.updateMany({

                                where: {

                                    id: product.id,

                                    stock: {
                                        gte: item.quantity
                                    }

                                },

                                data: {

                                    stock: {
                                        decrement: item.quantity
                                    }

                                }

                            });

                        if (stockUpdate.count !== 1) {

                            throw orderError(
                                `Insufficient stock for ${product.name}.`,
                                409
                            );

                        }

                        total = total.plus(
                            product.price.mul(item.quantity)
                        );

                        purchasedItems.push({

                            productId: product.id,

                            productName: product.name,

                            quantity: item.quantity,

                            price: product.price

                        });

                    }

                    const order = await tx.order.create({

                        data: {

                            userId: req.session.userId,

                            total,

                            status: "Placed",

                            items: {
                                create: purchasedItems
                            }

                        }

                    });

                    return {
                        orderId: order.id,
                        total: order.total
                    };

                },

                {
                    isolationLevel:
                        Prisma.TransactionIsolationLevel.Serializable,

                    maxWait: 5000,

                    timeout: 10000
                }

            );

            res.status(201).json({

                message: "Order placed successfully!",

                orderId: result.orderId,

                total: result.total

            });

        } catch (error) {

            if (error.code === "P2034") {

                return res.status(409).json({
                    message:
                        "Order conflict detected. Refresh your cart and retry."
                });

            }

            if (error.status) {

                return res.status(error.status).json({
                    message: error.message
                });

            }

            next(error);

        }

    }
);


// =====================================
// GET CUSTOMER ORDER HISTORY
// =====================================

router.get(
    "/",
    requireLogin,
    async (req, res, next) => {

        try {

            const orders = await prisma.order.findMany({

                where: {
                    userId: req.session.userId
                },

                orderBy: {
                    createdAt: "desc"
                },

                include: {

                    items: {

                        select: {

                            productId: true,

                            productName: true,

                            quantity: true,

                            price: true

                        }

                    }

                }

            });

            const result = orders.map(order => ({

                id: order.id,

                total: order.total,

                status: order.status,

                createdAt: order.createdAt,

                items: order.items.map(item => ({

                    productId: item.productId,

                    quantity: item.quantity,

                    price: item.price,

                    product: {
                        name: item.productName
                    }

                }))

            }));

            res.json(result);

        } catch (error) {

            next(error);

        }

    }
);


// =====================================
// ADMIN: GET ALL CUSTOMER ORDERS
// =====================================

router.get(
    "/admin/all",
    requireAdmin,
    async (req, res, next) => {

        try {

            const orders = await prisma.order.findMany({

                include: {

                    user: {

                        select: {
                            id: true,
                            name: true,
                            email: true
                        }

                    },

                    items: {

                        select: {
                            productId: true,
                            productName: true,
                            quantity: true,
                            price: true
                        }

                    }

                },

                orderBy: {
                    createdAt: "desc"
                }

            });

            res.json(orders);

        } catch (error) {

            next(error);

        }

    }
);


// =====================================
// ADMIN: UPDATE ORDER STATUS
// =====================================

router.patch(
    "/:id/status",
    requireAdmin,
    async (req, res, next) => {

        try {

            const orderId = Number(req.params.id);

            if (
                !Number.isSafeInteger(orderId) ||
                orderId <= 0
            ) {

                return res.status(400).json({
                    message: "Invalid order ID."
                });

            }

            const parsed = statusSchema.safeParse(req.body);

            if (!parsed.success) {

                return res.status(400).json({
                    message: "Invalid order status."
                });

            }

            const nextStatus = parsed.data.status;

            const result = await prisma.$transaction(

                async tx => {

                    const order = await tx.order.findUnique({

                        where: {
                            id: orderId
                        },

                        include: {
                            items: true
                        }

                    });

                    if (!order) {

                        throw orderError(
                            "Order not found.",
                            404
                        );

                    }

                    if (
                        order.status === "Delivered" ||
                        order.status === "Cancelled"
                    ) {

                        throw orderError(
                            "This order is already finalized.",
                            409
                        );

                    }

                    const currentIndex =
                        progressStatuses.indexOf(order.status);

                    const nextIndex =
                        progressStatuses.indexOf(nextStatus);

                    if (currentIndex === -1) {

                        throw orderError(
                            "Current order status is invalid.",
                            409
                        );

                    }

                    // Cancellation is only supported before shipping
                    if (nextStatus === "Cancelled") {

                        if (
                            !["Placed", "Processing"]
                                .includes(order.status)
                        ) {

                            throw orderError(
                                "Shipped orders cannot be cancelled using this demo.",
                                409
                            );

                        }

                        // Restore the inventory
                        for (const item of order.items) {

                            await tx.product.update({

                                where: {
                                    id: item.productId
                                },

                                data: {

                                    stock: {
                                        increment: item.quantity
                                    }

                                }

                            });

                        }

                        const updated =
                            await tx.order.updateMany({

                                where: {
                                    id: orderId,
                                    status: order.status
                                },

                                data: {
                                    status: "Cancelled"
                                }

                            });

                        if (updated.count !== 1) {

                            throw orderError(
                                "Order status changed. Refresh and retry.",
                                409
                            );

                        }

                        return {
                            status: "Cancelled"
                        };

                    }

                    // Allow movement to the next status only
                    if (nextIndex !== currentIndex + 1) {

                        throw orderError(
                            "Order must progress to the next status.",
                            400
                        );

                    }

                    const updated = await tx.order.updateMany({

                        where: {
                            id: orderId,
                            status: order.status
                        },

                        data: {
                            status: nextStatus
                        }

                    });

                    if (updated.count !== 1) {

                        throw orderError(
                            "Order status changed. Refresh and retry.",
                            409
                        );

                    }

                    return {
                        status: nextStatus
                    };

                },

                {
                    isolationLevel:
                        Prisma.TransactionIsolationLevel.Serializable,

                    maxWait: 5000,

                    timeout: 10000
                }

            );

            res.json({

                message: "Order status updated successfully.",

                orderId,

                status: result.status

            });

        } catch (error) {

            if (error.code === "P2034") {

                return res.status(409).json({
                    message:
                        "Order changed during processing. Refresh and retry."
                });

            }

            if (error.status) {

                return res.status(error.status).json({
                    message: error.message
                });

            }

            next(error);

        }

    }
);


// =====================================
// EXPORT ORDER ROUTER
// =====================================

module.exports = router;
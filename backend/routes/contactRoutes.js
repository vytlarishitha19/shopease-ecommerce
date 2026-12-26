"use strict";

const express = require("express");
const router = express.Router();

const { prisma } = require("../config/database");
const {
    requireLogin,
    requireAdmin
} = require("../middleware/authMiddleware");

// POST /api/contact
// Submit a customer contact message
router.post("/", async (req, res, next) => {
    try {
        const name = String(req.body.name || "").trim();
        const email = String(req.body.email || "").trim().toLowerCase();
        const subject = String(req.body.subject || "").trim();
        const message = String(req.body.message || "").trim();

        const validEmail =
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

        if (
            name.length < 2 ||
            name.length > 100 ||
            !validEmail ||
            email.length > 255 ||
            subject.length < 3 ||
            subject.length > 150 ||
            message.length < 10 ||
            message.length > 2000
        ) {
            return res.status(400).json({
                message: "Please complete all contact fields correctly."
            });
        }

        const savedMessage = await prisma.contactMessage.create({
            data: {
                userId: req.session?.userId || null,
                name,
                email,
                subject,
                message
            }
        });

        res.status(201).json({
            message: "Your message has been sent successfully. Our team will get back to you soon.",
            id: savedMessage.id
        });

    } catch (error) {
        next(error);
    }
});

// GET /api/contact
// Admin: view all customer messages
router.get("/", requireAdmin, async (req, res, next) => {
    try {
        const messages = await prisma.contactMessage.findMany({
            orderBy: {
                createdAt: "desc"
            }
        });

        res.json(messages);

    } catch (error) {
        next(error);
    }
});

// PATCH /api/contact/:id
// Admin: update contact message status
router.patch("/:id", requireAdmin, async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        const status = String(req.body.status || "").trim();

        const allowedStatuses = [
            "New",
            "In Progress",
            "Resolved"
        ];

        if (
            !Number.isSafeInteger(id) ||
            id <= 0 ||
            !allowedStatuses.includes(status)
        ) {
            return res.status(400).json({
                message: "Invalid message ID or status."
            });
        }

        const existing = await prisma.contactMessage.findUnique({
            where: { id }
        });

        if (!existing) {
            return res.status(404).json({
                message: "Contact message not found."
            });
        }

        const updated = await prisma.contactMessage.update({
            where: { id },
            data: { status }
        });

        res.json({
            message: "Contact message status updated.",
            contactMessage: updated
        });

    } catch (error) {
        next(error);
    }
});

module.exports = router;
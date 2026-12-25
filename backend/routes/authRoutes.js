// =======================================
// SHOPEASE USER AUTHENTICATION
// PostgreSQL + Prisma ORM
// =======================================

const express = require("express");
const bcrypt = require("bcryptjs");
const { z } = require("zod");

const { prisma } = require("../config/database");

const router = express.Router();


// =======================================
// REGISTRATION VALIDATION
// =======================================

const registerSchema = z.object({

    name: z.string().trim().min(2).max(100),

    email: z.string().trim().email().max(255),

    password: z.string().min(8).max(72)

});


// =======================================
// LOGIN VALIDATION
// =======================================

const loginSchema = z.object({

    email: z.string().trim().email(),

    password: z.string().min(1)

});


// =======================================
// USER REGISTRATION
// =======================================

router.post("/register", async (req, res, next) => {

    try {

        const parsed = registerSchema.safeParse(req.body);

        if (!parsed.success) {

            return res.status(400).json({
                message: "Invalid registration details."
            });

        }

        const name = parsed.data.name;

        const email = parsed.data.email.toLowerCase();

        const password = parsed.data.password;

        // bcrypt limits passwords to 72 UTF-8 bytes
        if (Buffer.byteLength(password, "utf8") > 72) {

            return res.status(400).json({
                message: "Password is too long."
            });

        }

        // Check existing user
        const existingUser = await prisma.user.findUnique({

            where: {
                email: email
            }

        });

        if (existingUser) {

            return res.status(409).json({
                message: "Email already registered."
            });

        }

        // Hash password before storing
        const hashedPassword = await bcrypt.hash(
            password,
            12
        );

        // Create new user
        await prisma.user.create({

            data: {

                name: name,

                email: email,

                passwordHash: hashedPassword,

                role: "customer"

            }

        });

        res.status(201).json({

            message: "Registration successful. Please login."

        });

    } catch (error) {

        if (error.code === "P2002") {

            return res.status(409).json({
                message: "Email already registered."
            });

        }

        next(error);

    }

});


// =======================================
// USER LOGIN
// =======================================

router.post("/login", async (req, res, next) => {

    try {

        const parsed = loginSchema.safeParse(req.body);

        if (!parsed.success) {

            return res.status(400).json({
                message: "Invalid login details."
            });

        }

        const email = parsed.data.email.toLowerCase();

        const password = parsed.data.password;

        // Find user
        const user = await prisma.user.findUnique({

            where: {
                email: email
            }

        });

        if (!user) {

            return res.status(401).json({
                message: "Invalid email or password."
            });

        }

        // Compare password
        const passwordMatches = await bcrypt.compare(
            password,
            user.passwordHash
        );

        if (!passwordMatches) {

            return res.status(401).json({
                message: "Invalid email or password."
            });

        }

        // Regenerate session after login
        req.session.regenerate(error => {

            if (error) {
                return next(error);
            }

            req.session.userId = user.id;

            req.session.save(error => {

                if (error) {
                    return next(error);
                }

                res.status(200).json({

                    message: "Login successful.",

                    user: {
                        id: user.id,
                        name: user.name,
                        email: user.email
                    }

                });

            });

        });

    } catch (error) {

        next(error);

    }

});


// =======================================
// GET CURRENT USER
// =======================================

router.get("/me", async (req, res, next) => {

    try {

        if (!req.session || !req.session.userId) {

            return res.status(401).json({
                message: "Not authenticated."
            });

        }

        const user = await prisma.user.findUnique({

            where: {
                id: req.session.userId
            },

            select: {
                id: true,
                name: true,
                email: true,
                role: true
            }

        });

        if (!user) {

            return res.status(401).json({
                message: "User not found."
            });

        }

        res.json(user);

    } catch (error) {

        next(error);

    }

});


// =======================================
// USER LOGOUT
// =======================================

router.post("/logout", (req, res, next) => {

    req.session.destroy(error => {

        if (error) {
            return next(error);
        }

        res.clearCookie("shopease.sid", {

            path: "/",

            httpOnly: true,

            sameSite: "lax",

            secure: process.env.NODE_ENV === "production"

        });

        res.json({
            message: "Logged out successfully."
        });

    });

});

module.exports = router;
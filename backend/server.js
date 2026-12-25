
// ============================================
// SHOPEASE E-COMMERCE APPLICATION
// Express + PostgreSQL + Prisma
// ============================================


// ============================================
// LOAD ENVIRONMENT VARIABLES
// ============================================

require("dotenv").config();


// ============================================
// IMPORT PACKAGES
// ============================================

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const session = require("express-session");
const { Pool } = require("pg");
const { rateLimit } = require("express-rate-limit");
const path = require("path");
const multer = require("multer");

const PgSession =
    require("connect-pg-simple")(session);


// ============================================
// DATABASE CONNECTION
// ============================================

const {
    connectDatabase
} = require("./config/database");


// ============================================
// IMPORT ROUTES
// ============================================

const productRoutes =
    require("./routes/productRoutes");

const authRoutes =
    require("./routes/authRoutes");

const orderRoutes =
    require("./routes/orderRoutes");


// ============================================
// INITIALIZE EXPRESS
// ============================================

const app = express();


// ============================================
// ENVIRONMENT CONFIGURATION
// ============================================

const PORT = Number(process.env.PORT) || 5001;

const NODE_ENV =
    process.env.NODE_ENV || "development";

const IS_PRODUCTION =
    NODE_ENV === "production";

const FRONTEND_ORIGIN =
    process.env.FRONTEND_ORIGIN ||
    "http://127.0.0.1:5500";

const SESSION_SECRET =
    process.env.SESSION_SECRET;

const FRONTEND_DIRECTORY =
    path.join(__dirname, "../frontend");


// ============================================
// VALIDATE CONFIGURATION
// ============================================

if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is missing.");
}

if (
    !SESSION_SECRET ||
    SESSION_SECRET.length < 32
) {
    throw new Error(
        "SESSION_SECRET must contain at least 32 characters."
    );
}


// ============================================
// TRUST RENDER REVERSE PROXY
// ============================================

if (IS_PRODUCTION) {
    app.set("trust proxy", 1);
}


// ============================================
// SECURITY MIDDLEWARE
// ============================================

app.disable("x-powered-by");

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            imgSrc: [
                "'self'",
                "data:",
                "https://res.cloudinary.com"
            ]
        }
    }
}));


// ============================================
// CORS CONFIGURATION
// ============================================

app.use(cors({

    origin: FRONTEND_ORIGIN,

    credentials: true,

    methods: [
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
        "OPTIONS"
    ],

    allowedHeaders: [
        "Content-Type"
    ]

}));


// ============================================
// BODY PARSING
// ============================================

app.use(express.json({
    limit: "20kb"
}));

app.use(express.urlencoded({
    extended: false,
    limit: "20kb"
}));


// ============================================
// REQUEST ORIGIN VALIDATION
// ============================================

app.use((req, res, next) => {

    const safeMethods = [
        "GET",
        "HEAD",
        "OPTIONS"
    ];

    if (safeMethods.includes(req.method)) {
        return next();
    }

    const origin = req.get("Origin");

    if (
        origin &&
        origin !== FRONTEND_ORIGIN
    ) {
        return res.status(403).json({
            message: "Request origin not allowed."
        });
    }

    next();

});


// ============================================
// POSTGRESQL SESSION POOL
// ============================================

const sessionPool = new Pool({

    connectionString: process.env.DATABASE_URL,

    max: 5,

    idleTimeoutMillis: 30000,

    connectionTimeoutMillis: 5000

});


// ============================================
// SESSION STORAGE
// ============================================

const sessionStore = new PgSession({

    pool: sessionPool,

    tableName: "session",

    createTableIfMissing: true

});


// ============================================
// SESSION CONFIGURATION
// ============================================

app.use(session({

    name: "shopease.sid",

    store: sessionStore,

    secret: SESSION_SECRET,

    resave: false,

    saveUninitialized: false,

    rolling: false,

    cookie: {

        httpOnly: true,

        secure: IS_PRODUCTION,

        sameSite: "lax",

        path: "/",

        maxAge: 24 * 60 * 60 * 1000

    }

}));


// ============================================
// AUTHENTICATION RATE LIMITING
// ============================================

const authLimiter = rateLimit({

    windowMs: 15 * 60 * 1000,

    limit: 20,

    standardHeaders: "draft-8",

    legacyHeaders: false,

    message: {
        message:
            "Too many authentication attempts. Try again later."
    }

});


// ============================================
// LOCAL PRODUCT IMAGE STORAGE
// TEMPORARY - WILL BE REPLACED
// WITH CLOUDINARY STORAGE
// ============================================

const productImageDirectory = path.join(
    __dirname,
    "uploads",
    "products"
);


// ============================================
// SERVE LOCAL PRODUCT IMAGES
// ============================================

app.use(

    "/uploads/products",

    (req, res, next) => {

        res.setHeader(
            "Cross-Origin-Resource-Policy",
            "cross-origin"
        );

        next();

    },

    express.static(productImageDirectory, {
        dotfiles: "ignore",
        index: false,
        fallthrough: false
    })

);


// ============================================
// API INFORMATION
// ============================================

app.get("/api", (req, res) => {

    res.status(200).json({

        application: "ShopEase",

        message: "ShopEase E-Commerce Backend API",

        status: "running",

        environment: NODE_ENV,

        database: "PostgreSQL",

        orm: "Prisma"

    });

});


// ============================================
// PRODUCT ROUTES
// ============================================

app.use(
    "/api/products",
    productRoutes
);


// ============================================
// AUTHENTICATION RATE LIMITING
// ============================================

app.use(
    [
        "/api/auth/register",
        "/api/auth/login"
    ],
    authLimiter
);


// ============================================
// AUTHENTICATION ROUTES
// ============================================

app.use(
    "/api/auth",
    authRoutes
);


// ============================================
// ORDER ROUTES
// ============================================

app.use(
    "/api/orders",
    orderRoutes
);


// ============================================
// API NOT FOUND HANDLER
// ============================================

app.use("/api", (req, res) => {

    res.status(404).json({
        message: "API endpoint not found."
    });

});


// ============================================
// SERVE FRONTEND
// ============================================

app.use(express.static(FRONTEND_DIRECTORY));


// ============================================
// HOMEPAGE
// ============================================

app.get("/", (req, res) => {

    res.sendFile(
        path.join(FRONTEND_DIRECTORY, "index.html")
    );

});


// ============================================
// GLOBAL ERROR HANDLER
// ============================================

app.use((error, req, res, next) => {

    console.error(
        "ShopEase Backend Error:",
        error
    );

    if (res.headersSent) {
        return next(error);
    }

    // File upload errors

    if (error instanceof multer.MulterError) {

        const status =
            error.code === "LIMIT_FILE_SIZE"
                ? 413
                : 400;

        return res.status(status).json({

            message:
                error.code === "LIMIT_FILE_SIZE"
                    ? "Image must not exceed 5 MB."
                    : "Invalid image upload."

        });

    }

    // Invalid JSON

    if (
        error instanceof SyntaxError &&
        error.status === 400 &&
        "body" in error
    ) {

        return res.status(400).json({
            message: "Invalid JSON request."
        });

    }

    // Client errors

    const statusCode =
        Number.isInteger(error.status) &&
        error.status >= 400 &&
        error.status < 500
            ? error.status
            : 500;

    res.status(statusCode).json({

        message:
            statusCode === 500
                ? "Internal server error."
                : error.message

    });

});


// ============================================
// START SERVER
// ============================================

async function startServer() {

    try {

        await connectDatabase();

        app.listen(PORT, "0.0.0.0", () => {

            console.log("");
            console.log("====================================");
            console.log("       SHOPEASE APPLICATION");
            console.log("====================================");

            console.log(
                `Port: ${PORT}`
            );

            console.log(
                `Environment: ${NODE_ENV}`
            );

            console.log(
                "Database: PostgreSQL"
            );

            console.log(
                "ORM: Prisma"
            );

            console.log(
                "Frontend: Express Static Hosting"
            );

            console.log("====================================");

        });

    } catch (error) {

        console.error(
            "Failed to start ShopEase:",
            error
        );

        process.exit(1);

    }

}


// ============================================
// INITIALIZE SERVER
// ============================================

startServer();

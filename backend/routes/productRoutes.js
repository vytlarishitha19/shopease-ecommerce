
// ============================================
// SHOPEASE PRODUCT MANAGEMENT ROUTES
// PostgreSQL + Prisma ORM + Cloudinary
// ============================================

const express = require("express");
const { z } = require("zod");
const multer = require("multer");
const sharp = require("sharp");

const { randomUUID } = require("crypto");

const { prisma } = require("../config/database");
const cloudinary = require("../config/cloudinary");

const {
    requireAdmin
} = require("../middleware/authMiddleware");

const router = express.Router();


// ============================================
// PRODUCT VALIDATION
// ============================================

const productSchema = z.object({

    name: z.string()
        .trim()
        .min(2)
        .max(150),

    description: z.string()
        .max(3000)
        .default(""),

    category: z.string()
        .trim()
        .min(2)
        .max(100),

    price: z.number()
        .finite()
        .nonnegative()
        .max(9999999999.99)
        .refine(
            value =>
                Math.abs(
                    value * 100 - Math.round(value * 100)
                ) < 0.000001,
            "Price must have at most two decimal places."
        ),

    stock: z.number()
        .int()
        .min(0)
        .max(1000000)

}).strict();


// ============================================
// HELPER: VALIDATE PRODUCT ID
// ============================================

function getProductId(req) {

    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id <= 0) {
        return null;
    }

    return id;
}


// ============================================
// IMAGE UPLOAD CONFIGURATION
// ============================================

const upload = multer({

    storage: multer.memoryStorage(),

    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1,
        fields: 0,
        parts: 1
    },

    fileFilter: (req, file, callback) => {

        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (!allowedTypes.includes(file.mimetype)) {

            const error = new Error(
                "Only JPEG, PNG and WebP images are allowed."
            );

            error.status = 400;

            return callback(error);
        }

        callback(null, true);
    }

});


// ============================================
// GET ALL PRODUCTS
// ============================================

router.get("/", async (req, res, next) => {

    try {

        const category = req.query.category;

        if (
            category !== undefined &&
            (
                typeof category !== "string" ||
                category.length > 100
            )
        ) {

            return res.status(400).json({
                message: "Invalid category."
            });
        }

        const products = await prisma.product.findMany({

            where: category
                ? { category }
                : {},

            orderBy: {
                id: "desc"
            },

            select: {
                id: true,
                name: true,
                description: true,
                category: true,
                price: true,
                stock: true,
                imageUrl: true
            }

        });

        res.status(200).json(products);

    } catch (error) {

        next(error);
    }

});


// ============================================
// GET AVAILABLE CATEGORIES
// ============================================

router.get("/categories", async (req, res, next) => {

    try {

        const categories = await prisma.product.findMany({

            select: {
                category: true
            },

            distinct: ["category"],

            orderBy: {
                category: "asc"
            }

        });

        res.json(
            categories.map(item => item.category)
        );

    } catch (error) {

        next(error);
    }

});


// ============================================
// GET PRODUCT BY ID
// ============================================

router.get("/:id", async (req, res, next) => {

    try {

        const id = getProductId(req);

        if (!id) {

            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        const product = await prisma.product.findUnique({

            where: { id }

        });

        if (!product) {

            return res.status(404).json({
                message: "Product not found."
            });
        }

        res.json(product);

    } catch (error) {

        next(error);
    }

});


// ============================================
// CREATE PRODUCT - ADMIN ONLY
// ============================================

router.post("/", requireAdmin, async (req, res, next) => {

    try {

        const parsed = productSchema.safeParse(req.body);

        if (!parsed.success) {

            return res.status(400).json({
                message: "Invalid product details."
            });
        }

        const data = parsed.data;

        const product = await prisma.product.create({

            data: {

                name: data.name,
                description: data.description,
                category: data.category,
                price: data.price.toFixed(2),
                stock: data.stock

            }

        });

        res.status(201).json({

            message: "Product created successfully.",

            product

        });

    } catch (error) {

        next(error);
    }

});


// ============================================
// UPDATE PRODUCT - ADMIN ONLY
// ============================================

router.put("/:id", requireAdmin, async (req, res, next) => {

    try {

        const id = getProductId(req);

        const parsed = productSchema.safeParse(req.body);

        if (!id || !parsed.success) {

            return res.status(400).json({
                message: "Invalid product details."
            });
        }

        const data = parsed.data;

        const result = await prisma.product.updateMany({

            where: { id },

            data: {

                name: data.name,
                description: data.description,
                category: data.category,
                price: data.price.toFixed(2),
                stock: data.stock

            }

        });

        if (result.count === 0) {

            return res.status(404).json({
                message: "Product not found."
            });
        }

        res.json({
            message: "Product updated successfully."
        });

    } catch (error) {

        next(error);
    }

});


// ============================================
// DELETE PRODUCT - ADMIN ONLY
// ============================================

router.delete("/:id", requireAdmin, async (req, res, next) => {

    try {

        const id = getProductId(req);

        if (!id) {

            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        // Preserve products referenced by orders
        const result = await prisma.product.deleteMany({

            where: {

                id,

                orderItems: {
                    none: {}
                }

            }

        });

        if (result.count === 0) {

            return res.status(409).json({
                message:
                    "Product not found or belongs to an existing order."
            });
        }

        res.json({
            message: "Product deleted successfully."
        });

    } catch (error) {

        next(error);
    }

});


// ============================================
// UPLOAD PRODUCT IMAGE - ADMIN ONLY
// CLOUDINARY STORAGE
// ============================================

router.post(
    "/:id/image",

    requireAdmin,

    upload.single("image"),

    async (req, res, next) => {

        let cloudinaryPublicId = null;

        try {

            const id = getProductId(req);

            if (!id) {

                return res.status(400).json({
                    message: "Invalid product ID."
                });
            }

            if (!req.file) {

                return res.status(400).json({
                    message: "Please select a product image."
                });
            }

            const product = await prisma.product.findUnique({

                where: { id }

            });

            if (!product) {

                return res.status(404).json({
                    message: "Product not found."
                });
            }


            // ====================================
            // VALIDATE ACTUAL IMAGE CONTENT
            // ====================================

            let imageBuffer;

            try {

                const processor = sharp(
                    req.file.buffer,
                    {
                        limitInputPixels: 20000000
                    }
                );

                const metadata = await processor.metadata();

                const allowedFormats = [
                    "jpeg",
                    "png",
                    "webp"
                ];

                if (
                    !allowedFormats.includes(metadata.format)
                ) {

                    return res.status(400).json({
                        message: "Unsupported image format."
                    });
                }

                imageBuffer = await sharp(
                    req.file.buffer,
                    {
                        limitInputPixels: 20000000
                    }
                )

                    .rotate()

                    .resize(800, 800, {
                        fit: "inside",
                        withoutEnlargement: true
                    })

                    .webp({
                        quality: 82
                    })

                    .toBuffer();

            } catch (error) {

                return res.status(400).json({
                    message: "Invalid image file."
                });
            }


            // ====================================
            // UPLOAD PROCESSED IMAGE TO CLOUDINARY
            // ====================================

            const publicId = `product-${id}-${randomUUID()}`;

            const cloudinaryResult = await new Promise(
                (resolve, reject) => {

                    const stream = cloudinary.uploader.upload_stream(

                        {
                            folder: "shopease/products",
                            public_id: publicId,
                            resource_type: "image",
                            format: "webp"
                        },

                        (error, result) => {

                            if (error) {
                                return reject(error);
                            }

                            resolve(result);
                        }

                    );

                    stream.end(imageBuffer);

                }
            );

            cloudinaryPublicId = cloudinaryResult.public_id;


            // ====================================
            // SAVE CLOUDINARY URL TO NEON
            // ====================================

            const imageUrl = cloudinaryResult.secure_url;

            const updatedProduct = await prisma.product.update({

                where: { id },

                data: {
                    imageUrl
                }

            });


            // ====================================
            // RESPONSE
            // ====================================

            res.status(200).json({

                message:
                    "Product image uploaded successfully.",

                imageUrl,

                product: updatedProduct

            });

        } catch (error) {

            // Remove uploaded image if database update fails
            if (cloudinaryPublicId) {

                await cloudinary.uploader.destroy(
                    cloudinaryPublicId
                ).catch(() => {});

            }

            next(error);
        }

    }
);


// ============================================
// EXPORT ROUTER
// ============================================

module.exports = router;

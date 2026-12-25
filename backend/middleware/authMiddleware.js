const { prisma } = require("../config/database");

function requireLogin(req, res, next) {

    if (!req.session?.userId) {

        return res.status(401).json({
            message: "Please login first."
        });

    }

    next();
}


async function requireAdmin(req, res, next) {

    try {

        if (!req.session?.userId) {

            return res.status(401).json({
                message: "Authentication required."
            });

        }

        const user = await prisma.user.findUnique({

            where: {
                id: req.session.userId
            }

        });

        if (!user || user.role !== "admin") {

            return res.status(403).json({
                message: "Administrator access required."
            });

        }

        next();

    } catch (error) {

        next(error);

    }

}

module.exports = {
    requireLogin,
    requireAdmin
};
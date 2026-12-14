import "dotenv/config";
import express from "express";
import cookieParser from "cookie-parser";
import authRoute from "./routes/auth-routes";
import { startTokenCleanupJob } from "./cron";
import passport from "./passport";
import webhookRoutes from "./routes/webhook-routes";
import dashboardRoutes from './routes/dashboard-routes';
import cors from 'cors';

const app = express();

app.use(express.json({
    verify: (req: any, res, buf) => {
        req.rawBody = buf;
    }
}));

app.use(cookieParser());

app.use(passport.initialize());

app.use("/api/auth", authRoute);
app.use("/api/webhook", webhookRoutes);
app.use("/api/dashboard" , dashboardRoutes);


app.get("/health" , (req,res) => {
    res.status(200).json({
        status: "ok",
        uptime: process.uptime()
    })
})

const port = process.env.PORT;

app.listen(port , () => {
    console.log(`server is running on port ${port}`);
})

startTokenCleanupJob();
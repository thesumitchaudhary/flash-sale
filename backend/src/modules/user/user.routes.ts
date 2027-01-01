import { Router } from "express";
import { userController } from "./user.controller.js";

const userRoutes = Router();

userRoutes.get("/", userController.list);

export default userRoutes;

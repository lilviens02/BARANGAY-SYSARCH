import { apiRequest } from "./client";

export const login = (email, password) =>
  apiRequest("/login", {
    method: "POST",
    body: JSON.stringify({ email, password })
  });

export const register = (data) =>
  apiRequest("/register", {
    method: "POST",
    body: JSON.stringify(data)
  });
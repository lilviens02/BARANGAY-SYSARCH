import { apiRequest } from "./client";

export const getMyRequests = (id) =>
  apiRequest(`/resident-requests/${id}`);

export const submitRequest = (formData) =>
  apiRequest("/requests", {
    method: "POST",
    body: formData
  });
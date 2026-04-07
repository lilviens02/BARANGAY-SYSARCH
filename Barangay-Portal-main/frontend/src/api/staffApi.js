import { apiRequest } from "./client";

export const getRequests = (search, status) =>
  apiRequest(`/requests?search=${search}&status=${status}`);

export const approveRequest = (id) =>
  apiRequest(`/requests/${id}/approve`, { method: "POST" });

export const rejectRequest = (id) =>
  apiRequest(`/requests/${id}/reject`, { method: "POST" });

export const getResidents = (search) =>
  apiRequest(`/users?search=${search}`);
import { Routes, Route, Navigate } from "react-router-dom"
import { Toaster } from "sonner"
import DashboardPage from "./pages/dashboard"
import { ProtectedRoute } from "./components/protected-route"

export default function App() {
  return (
    <>
      <main className="min-h-screen">
        <Routes>
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Toaster position="top-center" />
    </>
  )
}


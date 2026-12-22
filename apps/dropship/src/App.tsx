import { RatesPage } from "./pages/rates-page";
import { StorePage } from "./pages/store-page";
import { RewardsPage } from "./pages/rewards-page";
import { InvitePage } from "./pages/invite-page";
import { Route, Routes } from "react-router-dom";
import { LoginPage } from "./pages/login-page";
import { SignupPage } from "./pages/signup-page";
import { RequireDropshipper } from "./components/require-dropshipper";
import { PortalLayout } from "./components/portal-layout";
import { CatalogPage } from "./pages/catalog-page";
import { ProductPage } from "./pages/product-page";
import { ProfilePage } from "./pages/profile-page";
import { NewOrderPage } from "./pages/new-order-page";
import { OrdersPage } from "./pages/orders-page";
import { WalletPage } from "./pages/wallet-page";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route
        path="/*"
        element={
          <RequireDropshipper>
            <PortalLayout />
          </RequireDropshipper>
        }
      >
        <Route index element={<CatalogPage />} />
        <Route path="product/:id" element={<ProductPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="new-order" element={<NewOrderPage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="wallet" element={<WalletPage />} />
        <Route path="store" element={<StorePage />} />
        <Route path="rewards" element={<RewardsPage />} />
        <Route path="invite" element={<InvitePage />} />
        <Route path="rates" element={<RatesPage />} />
        <Route path="*" element={<CatalogPage />} />
      </Route>
    </Routes>
  );
}

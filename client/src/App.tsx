import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import AuthGate from "./components/AuthGate";
import { I18nProvider } from "./contexts/I18nContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import Auth from "./pages/Auth";
import Controller from "./pages/Controller";
import EliteMission from "./pages/EliteMission";
import Home from "./pages/Home";
import OrbitSkyline, {
  OrbitNavigation,
  OrbitTools,
} from "./pages/OrbitSkyline";
import AndroidFiles from "./pages/AndroidFiles";
import Demo from "./pages/Demo";
import DemoAdmin from "./pages/DemoAdmin";
import DotWorkspace from "./pages/DotWorkspace";

// Everything behind AuthGate requires a session; an unauthenticated visitor is
// shown the sign-in screen first. `/demo` is the only public entry point (lead
// capture page), so it renders outside the gate.
function ProtectedRoutes() {
  return (
    <div className="orbit-layout">
      <Switch>
        <Route path={"/"} component={OrbitSkyline} />
        <Route path={"/missions"} component={Home} />
        <Route path={"/tools"} component={OrbitTools} />
        <Route path={"/core/controller"} component={Controller} />
        <Route path={"/core/elite"} component={EliteMission} />
        <Route path={"/core/dot"} component={DotWorkspace} />
        <Route path={"/android/files"} component={AndroidFiles} />
        <Route path={"/core/demo-requests"} component={DemoAdmin} />
        {/* Account system is Google OAuth only (no password) — one sign-in
          screen for all legacy auth paths. */}
        <Route path={"/login"} component={Auth} />
        <Route path={"/register"} component={Auth} />
        <Route path={"/forgot-password"} component={Auth} />
        <Route path={"/404"} component={NotFound} />
        {/* Final fallback route */}
        <Route component={NotFound} />
      </Switch>
      <OrbitNavigation />
    </div>
  );
}

function Router() {
  return (
    <Switch>
      <Route path={"/demo"} component={Demo} />
      <Route>
        <AuthGate>
          <ProtectedRoutes />
        </AuthGate>
      </Route>
    </Switch>
  );
}

// NOTE: About Theme
// - First choose a default theme according to your design style (dark or light bg), than change color palette in index.css
//   to keep consistent foreground/background color across components
// - If you want to make theme switchable, pass `switchable` ThemeProvider and use `useTheme` hook

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider
        defaultTheme="light"
        // switchable
      >
        <I18nProvider>
          <TooltipProvider>
            <Toaster />
            <Router />
          </TooltipProvider>
        </I18nProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;

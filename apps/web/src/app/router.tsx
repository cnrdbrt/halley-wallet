// Routes ↔ prototype screens (HALLEY-SPEC §7.2).
import { Navigate, createBrowserRouter, createHashRouter, type RouteObject } from 'react-router-dom';
import { GuestOnly, RequireAuth, Shell } from './Shell';
import { Login } from '../screens/auth/Login';
import { Otp } from '../screens/auth/Otp';
import { Recover } from '../screens/auth/Recover';
import { RecoveryCode } from '../screens/auth/RecoveryCode';
import { SetPassword } from '../screens/auth/SetPassword';
import { Signup } from '../screens/auth/Signup';
import { TelegramLink } from '../screens/auth/TelegramLink';
import { Welcome } from '../screens/auth/Welcome';
import { AddAccount } from '../screens/AddAccount';
import { AssetDetail } from '../screens/AssetDetail';
import { Cash } from '../screens/Cash';
import { CashConfirm } from '../screens/CashConfirm';
import { CashDeposit } from '../screens/CashDeposit';
import { Done } from '../screens/Done';
import { Home } from '../screens/Home';
import { Manage } from '../screens/Manage';
import { Receive } from '../screens/Receive';
import { RecoverySettings } from '../screens/RecoverySettings';
import { Send } from '../screens/Send';
import { SendConfirm } from '../screens/SendConfirm';
import { Settings } from '../screens/Settings';
import { Swap } from '../screens/Swap';
import { TwoFactor } from '../screens/TwoFactor';
import { TxDetail } from '../screens/TxDetail';
import { Orchestrator, OrchestratorDesk } from '../screens/Orchestrator';
import { PayGate, UsdtGate } from '../screens/OrchestratorGate';
import { Cards } from '../screens/Cards';
import { CardDetail } from '../screens/CardDetail';

const routes: RouteObject[] = [
  {
    element: <Shell />,
    children: [
      {
        element: <GuestOnly />,
        children: [
          { path: '/welcome', element: <Welcome /> },
          { path: '/signup', element: <Signup /> },
          { path: '/signup/password', element: <SetPassword mode="signup" /> },
          { path: '/signup/telegram', element: <TelegramLink /> },
          { path: '/login', element: <Login /> },
          { path: '/login/otp', element: <Otp /> },
          { path: '/recover', element: <Recover /> },
          { path: '/recover/password', element: <SetPassword mode="recover" /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          // The one-time recovery code is shown right after the session starts.
          { path: '/signup/recovery', element: <RecoveryCode /> },
          { path: '/', element: <Home /> },
          { path: '/asset/:symbol', element: <AssetDetail /> },
          { path: '/activity/:id', element: <TxDetail /> },
          { path: '/manage', element: <Manage /> },
          { path: '/accounts/new', element: <AddAccount /> },
          { path: '/send', element: <Send /> },
          { path: '/send/confirm', element: <SendConfirm /> },
          { path: '/send/done', element: <Done /> },
          { path: '/receive', element: <Receive /> },
          { path: '/swap', element: <Swap /> },
          { path: '/cards', element: <Cards /> },
          { path: '/cards/:id', element: <CardDetail /> },
          { path: '/cash', element: <Cash /> },
          { path: '/orchestrator', element: <Orchestrator /> },
          { path: '/orchestrator/operador', element: <OrchestratorDesk /> },
          { path: '/cash/deposit', element: <CashDeposit /> },
          { path: '/cash/confirm', element: <CashConfirm /> },
          { path: '/cash/done', element: <Done /> },
          { path: '/settings', element: <Settings /> },
          { path: '/settings/2fa', element: <TwoFactor /> },
          { path: '/settings/recovery', element: <RecoverySettings /> },
          { path: '/settings/password', element: <SetPassword mode="change" /> },
        ],
      },
      { path: '/orchestrator/gate/pay/:id', element: <PayGate /> },
      { path: '/orchestrator/gate/usdt/:identifier', element: <UsdtGate /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
];

// The extension popup is served from chrome-extension://…/index.html, so it routes on the hash.
export const router = __HALLEY_TARGET__ === 'extension' ? createHashRouter(routes) : createBrowserRouter(routes);

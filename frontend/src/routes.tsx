import { Navigate, type RouteObject } from "react-router";

import { GuestOnly, RequireAuth } from "./auth/RouteGuards";
import { AppErrorPage } from "./components/AppErrorPage";
import { LoginPage } from "./pages/auth/LoginPage";
import { RegisterPage } from "./pages/auth/RegisterPage";
import { ChatRoute } from "./pages/chats/ChatPage";
import { ChatsLayout } from "./pages/chats/ChatsLayout";
import { NoChatSelected } from "./pages/chats/NoChatSelected";
import { NotFoundPage } from "./pages/NotFoundPage";

export const routes: RouteObject[] = [
  {
    errorElement: <AppErrorPage scope="app" />,
    children: [
      { path: "/", element: <Navigate to="/chats" replace /> },
      {
        element: <GuestOnly />,
        children: [
          { path: "/login", element: <LoginPage /> },
          { path: "/register", element: <RegisterPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            path: "/chats",
            element: <ChatsLayout />,
            children: [
              { index: true, element: <NoChatSelected /> },
              { path: ":id", element: <ChatRoute />, errorElement: <AppErrorPage scope="chat" /> },
            ],
          },
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];

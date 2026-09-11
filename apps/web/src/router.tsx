import { createBrowserRouter } from "react-router-dom";
import { Landing } from "./routes/Landing";
import { TeacherLogin } from "./routes/TeacherLogin";
import { TeacherSignup } from "./routes/TeacherSignup";
import { TeacherLayout } from "./routes/TeacherLayout";
import { Dashboard } from "./routes/teacher/Dashboard";
import { Classes } from "./routes/teacher/Classes";
import { ClassRoster } from "./routes/teacher/ClassRoster";
import { TestBuilder } from "./routes/teacher/TestBuilder";
import { AiGenerate } from "./routes/teacher/AiGenerate";
import { TestPublish } from "./routes/teacher/TestPublish";
import { TestResults } from "./routes/teacher/TestResults";
import { HostConsole } from "./routes/teacher/HostConsole";
import { ProjectorView } from "./routes/ProjectorView";
import { JoinCode } from "./routes/student/JoinCode";
import { JoinDetails } from "./routes/student/JoinDetails";
import { Lobby } from "./routes/student/Lobby";
import { LiveRunner } from "./routes/student/LiveRunner";
import { PaperRunner } from "./routes/student/PaperRunner";
import { ResultView } from "./routes/student/ResultView";
import { NotFound } from "./routes/NotFound";
import { RequireAuth } from "./routes/RequireAuth";

export const router = createBrowserRouter([
  { path: "/", element: <Landing /> },
  { path: "/teacher/login", element: <TeacherLogin /> },
  { path: "/teacher/signup", element: <TeacherSignup /> },
  {
    path: "/teacher",
    element: (
      <RequireAuth>
        <TeacherLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <Dashboard /> },
      { path: "classes", element: <Classes /> },
      { path: "classes/:classId", element: <ClassRoster /> },
      { path: "tests/new/ai", element: <AiGenerate /> },
    ],
  },
  {
    path: "/teacher/tests/:testId/edit",
    element: (
      <RequireAuth>
        <TestBuilder />
      </RequireAuth>
    ),
  },
  {
    path: "/teacher/tests/:testId/publish",
    element: (
      <RequireAuth>
        <TestPublish />
      </RequireAuth>
    ),
  },
  {
    path: "/teacher/tests/:testId/results",
    element: (
      <RequireAuth>
        <TestResults />
      </RequireAuth>
    ),
  },
  {
    path: "/teacher/sessions/:sessionId/host",
    element: (
      <RequireAuth>
        <HostConsole />
      </RequireAuth>
    ),
  },
  { path: "/sessions/:sessionId/present", element: <ProjectorView /> },
  { path: "/join", element: <JoinCode /> },
  { path: "/join/:code", element: <JoinDetails /> },
  { path: "/s/:sessionId/lobby", element: <Lobby /> },
  { path: "/s/:sessionId/live", element: <LiveRunner /> },
  { path: "/s/:sessionId/paper", element: <PaperRunner /> },
  { path: "/s/:sessionId/result", element: <ResultView /> },
  { path: "*", element: <NotFound /> },
]);

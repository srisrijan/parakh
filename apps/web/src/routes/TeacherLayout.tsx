import { Outlet } from "react-router-dom";
import { TeacherSidebar } from "../features/teacher/TeacherSidebar";

export function TeacherLayout() {
  return (
    <div className="flex min-h-screen bg-canvas">
      <TeacherSidebar />
      <main className="min-w-0 flex-1">
        <Outlet />
      </main>
    </div>
  );
}

ALTER TABLE "TaskDependency" ADD CONSTRAINT "task_dependency_no_self_check" CHECK ("taskId" <> "blockingTaskId");

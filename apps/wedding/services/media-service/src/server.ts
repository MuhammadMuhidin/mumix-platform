import { createMediaApiRuntime } from '@/runtime';
import { startServer } from '@/shared/runtime';

const { app, port, prepare } = createMediaApiRuntime();
startServer(app, port, prepare);

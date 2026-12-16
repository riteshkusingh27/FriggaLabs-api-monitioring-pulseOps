import { Router } from 'express';
import { getIncidentDetail, getIncidents } from '../controllers/incidents.js';
import { parseObjectIdParam } from '../validators/query.js';

export const incidentRouter = Router();
incidentRouter.param('id', parseObjectIdParam);
incidentRouter.get('/', getIncidents);
incidentRouter.get('/:id', getIncidentDetail);

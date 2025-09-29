# Circuit Breaker & Queue Resilience - Operations Guide

## Overview

The Task Management API implements a sophisticated circuit breaker pattern for Redis/Bull queue connections that ensures system resilience and graceful degradation when Redis becomes unavailable.

## Circuit Breaker States

### 🟢 CLOSED (Normal Operation)
- **Description**: Redis connection is healthy
- **Queue Status**: Online - all background jobs process normally
- **Health Check**: `UP`
- **Operator Action**: None required

### 🟡 OPEN (Circuit Breaker Engaged)  
- **Description**: Redis connection has failed, circuit breaker is protecting the system
- **Queue Status**: Offline mode - jobs are queued in memory for later processing
- **Health Check**: `DEGRADED` (not `DOWN` - system remains functional!)
- **Operator Action**: 
  - ✅ **No immediate action required** - system continues to function
  - Monitor Redis connectivity
  - Plan Redis restoration when convenient

### 🔵 HALF_OPEN (Recovery Attempt)
- **Description**: Circuit breaker is testing if Redis connection has recovered
- **Queue Status**: Testing connectivity
- **Health Check**: `DEGRADED`
- **Operator Action**: Monitor for successful recovery

## Health Check Classifications

### Application Health States

| State | Meaning | Kubernetes Impact | Description |
|-------|---------|-------------------|-------------|
| `UP` | ✅ All systems operational | Receives traffic | Redis connected, queues online |
| `DEGRADED` | ⚠️ Reduced functionality | Receives traffic | Queue offline mode, core features work |
| `DOWN` | ❌ Critical failure | Traffic blocked | Database offline or critical error |

### Key Insight: `DEGRADED` ≠ `DOWN`

**Important**: When Redis is unavailable, the system status is `DEGRADED`, not `DOWN`. This is intentional:

- Core API functionality (CRUD operations, authentication) continues to work
- Background jobs are queued in memory and will process when Redis recovers
- Users experience no service interruption for primary features
- Kubernetes readiness probes pass, allowing continued traffic

## Queue Offline Mode

When the circuit breaker is OPEN, the system enters **offline queue mode**:

### What Works in Offline Mode:
- ✅ All REST API endpoints
- ✅ User authentication & authorization  
- ✅ Task CRUD operations
- ✅ Project management
- ✅ Database operations
- ✅ Real-time WebSocket updates

### What's Deferred:
- 📧 Email notifications (queued for later)
- 🧹 Background cleanup jobs (queued for later)
- 📊 Statistics calculations (queued for later)
- 🔄 Recurring task processing (queued for later)

### Job Processing Resumption:
- Jobs automatically process when Redis reconnects
- No data loss - all queued jobs execute in order
- No manual intervention required

## Configuration Parameters

```typescript
// Circuit Breaker Settings (configurable via environment variables)
QUEUES_CIRCUIT_BREAKER_THRESHOLD=5        // Failures before circuit opens
QUEUES_CIRCUIT_BREAKER_TIMEOUT=30000      // 30s before trying reconnection  
QUEUES_MAX_RETRY_ATTEMPTS=5               // Max reconnection attempts
QUEUES_OFFLINE_QUEUE_ENABLED=true         // Enable offline mode
```

## Monitoring & Alerting

### Recommended Monitoring

1. **Health Endpoint**: `GET /health`
   ```json
   {
     "status": "DEGRADED",
     "checks": {
       "queues": {
         "status": "DEGRADED", 
         "circuitBreakerStatus": "OPEN",
         "degraded": true
       }
     }
   }
   ```

2. **Application Logs**: Look for structured log entries:
   ```json
   {
     "level": "warn",
     "message": "Circuit breaker is OPEN - queues operating in offline mode",
     "circuitBreakerState": "OPEN",
     "failureCount": 5,
     "offlineMode": true
   }
   ```

### Alerting Strategy

#### 🚨 Immediate Alerts (P1)
- Database connectivity lost (`DOWN` status)
- Application startup failures
- Authentication system failures

#### ⚠️ Warning Alerts (P2)  
- Circuit breaker OPEN for > 5 minutes
- High failure rates in Redis connection attempts
- Queue processing backlog growing

#### 📊 Informational Alerts (P3)
- Circuit breaker state changes
- Queue connection recovery
- Performance metric degradation

## Troubleshooting Guide

### Redis Connection Issues

1. **Check Redis Status**:
   ```bash
   # Test Redis connectivity
   redis-cli ping
   
   # Check Redis logs
   docker logs redis-container
   
   # Verify Redis configuration
   redis-cli config get "*"
   ```

2. **Application Recovery**:
   - Circuit breaker automatically attempts reconnection
   - No application restart required
   - Monitor logs for recovery messages

3. **Manual Intervention** (if needed):
   ```bash
   # Restart Redis service
   systemctl restart redis
   # or
   docker restart redis-container
   
   # Application will automatically reconnect
   ```

### Health Check Failures

1. **DEGRADED Status**:
   - ✅ Normal during Redis outages
   - ✅ Application continues serving traffic
   - ⚠️ Alert if persists > 30 minutes

2. **DOWN Status**:
   - ❌ Critical - investigate immediately
   - Check database connectivity
   - Review application error logs
   - Consider service restart if needed

## Operational Best Practices

### During Redis Outages

1. **Don't Panic**: System designed for this scenario
2. **Monitor Core Functions**: Verify API endpoints respond
3. **Plan Maintenance**: Use outage window to fix Redis
4. **Communicate**: Update stakeholders on background job delays
5. **No Restart Needed**: Application handles recovery automatically

### Maintenance Windows

- Schedule Redis maintenance during low-traffic periods
- Background jobs will catch up after Redis recovery
- No service interruption for end users
- Plan for potential job processing backlog

### Capacity Planning

- Monitor queue lengths during recovery periods
- Consider Redis clustering for high availability
- Implement queue monitoring dashboards
- Plan for job processing spikes after outages

## Recovery Scenarios

### Successful Recovery
```
Circuit Breaker: OPEN → HALF_OPEN → CLOSED
Health Status: DEGRADED → DEGRADED → UP
Queue Status: Offline → Testing → Online
```

### Failed Recovery Attempts
```
Circuit Breaker: OPEN → HALF_OPEN → OPEN (retry)
Health Status: DEGRADED → DEGRADED → DEGRADED
Queue Status: Offline → Testing → Offline
```

## Emergency Procedures

### If System Shows DOWN Status

1. **Immediate Actions**:
   - Check database connectivity
   - Review error logs
   - Verify environment variables
   - Check disk space and memory

2. **Escalation**:
   - Page on-call engineer
   - Consider service restart
   - Activate incident response

### If Queues Stuck in Offline Mode

1. **Diagnostics**:
   - Verify Redis is actually running
   - Check network connectivity
   - Review circuit breaker logs
   - Validate Redis credentials

2. **Resolution**:
   - Usually resolves automatically
   - If not, restart application as last resort
   - Check for configuration issues

## Performance Impact

### Offline Mode Performance
- **API Response Times**: No impact (same as normal)
- **Memory Usage**: Slight increase (in-memory job queue)
- **Database Load**: No change
- **User Experience**: No degradation for core features

### Recovery Period Performance
- **Job Processing**: Temporary spike as backlog processes
- **Redis Load**: Higher than normal during catch-up
- **System Resources**: Monitor during job processing bursts

---

**Last Updated**: 2024-01-09  
**Reviewed By**: Infrastructure Team  
**Next Review**: Quarterly
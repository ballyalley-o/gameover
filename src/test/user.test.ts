/// <reference types="jest" />
import express from 'express'
import { App, db, pool, GLOBAL } from 'gameover'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import { randomUUID } from 'crypto'
import { users } from '../db/schema'


let app: express.Application
let adminToken: string

beforeAll(async () => {
  await db.delete(users)
  app = App.createApp()
  const [admin] = await db.insert(users).values({ firstname: 'Test admin', email: 'admin@gameover.test', role: 'admin' }).returning()
  adminToken = jwt.sign({ id: admin.id }, GLOBAL.JWT_SECRET)
})

afterAll(async () => {
  await db.delete(users)
  await pool.end()
})

describe('User Route', () => {
  let userId: string
  it('should create a user', async () => {
    const res = await request(app).post('/api/v1/auth/user').set('Authorization', `Bearer ${adminToken}`).send({
      firstname: 'John_test',
      lastname : 'Doe',
      email    : 'john_test@example.com',
      password : 'StrongPass1!'
    })

    expect(res.statusCode).toBe(201)
    expect(res.body.data).toHaveProperty('id')
    userId = res.body.data.id
  })

  it('should throw unsuccessful response if user already exists', async () => {
    const res = await request(app).post(`/api/v1/auth/user`).set('Authorization', `Bearer ${adminToken}`).send({ firstname: 'John_test', email: 'john_test@example.com', password: 'StrongPass1!' })

    expect(res.statusCode).toBe(409)
    expect(res.body.success).toBe(false)
    expect(res.body.message).toMatch(/Document already exists/i)
  })

  it('should get all users', async () => {
    const res = await request(app).get('/api/v1/auth/user').set('Authorization', `Bearer ${adminToken}`)
    expect(res.statusCode).toBe(200)
    expect(Array.isArray(res.body.data)).toBe(true)
  })

  it('should get a user by id', async () => {
    const res = await request(app).get(`/api/v1/auth/user/${userId}`).set('Authorization', `Bearer ${adminToken}`)
    expect(res.statusCode).toBe(200)
    expect(res.body.data).toHaveProperty('id', userId)
  })

  it('should update a user', async () => {
    const res = await request(app).put(`/api/v1/auth/user/${userId}`).set('Authorization', `Bearer ${adminToken}`).send({ firstname: 'Jane' })

    expect(res.statusCode).toBe(200)
    expect(res.body.data.firstname).toBe('Jane')
  })

  it('should throw unsuccessful response if user does not exist', async () => {
    const fakeId = randomUUID()
    const res    = await request(app).put(`/api/v1/auth/user/${fakeId}`).set('Authorization', `Bearer ${adminToken}`).send({ firstname: 'Ghosty' })

    expect(res.statusCode).toBe(404)
    expect(res.body.success).toBe(false)
    expect(res.body.message).toMatch(/Failed to find the requested document/i)
  })

  it('should delete a user', async () => {
    const res = await request(app).delete(`/api/v1/auth/user/${userId}`).set('Authorization', `Bearer ${adminToken}`)
    expect(res.statusCode).toBe(200)
    expect(res.body.data).toStrictEqual({})
  })
   it('should throw unsuccessful response if user does not exist before delete', async () => {
    const fakeId = randomUUID()
    const res    = await request(app).delete(`/api/v1/auth/user/${fakeId}`).set('Authorization', `Bearer ${adminToken}`).send({ firstname: 'Huey' })

    expect(res.statusCode).toBe(404)
    expect(res.body.success).toBe(false)
    expect(res.body.message).toMatch(/Failed to find the requested document/i)
  })
})
